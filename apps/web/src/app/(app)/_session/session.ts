import { toast } from "@/components/Toast";
import { createApiClient } from "@/core/api/client";
import { createStore } from "@/core/store/createStore";
import { baseName, dirName, nameStemRange } from "@/core/paths";
import { clearToken } from "@/core/session/token";
import type { AgentEvent } from "@/core/socket/protocol";
import { createSocket, socketUrl, type Socket, type SocketOptions } from "@/core/socket/socket";
import { createConnectionStore } from "@/features/connection/store";
import { fetchFiles, type FileListing } from "@/features/explorer/api";
import type { FileAction } from "@/features/explorer/components/FileMenu";
import { createExplorerStore } from "@/features/explorer/store";
import { createChecker, type Checker } from "@/features/editor/check";
import { resolveConflicts } from "@/features/editor/conflicts";
import { createSyncStore } from "@/features/editor/store";
import { createGitApi, type GitApi } from "@/features/git/api";
import { createGitStore } from "@/features/git/store";
import { createRunApi, type RunApi } from "@/features/run/api";
import { createRunStore } from "@/features/run/store";
import { createTabsStore } from "@/features/editor/tabs";
import { askForPath, askToConfirm, cancelDialogs } from "../_shell/dialogs";
import { showView } from "../_shell/navigation";

/**
 * One phone session with the agent: creates the stores and the socket, routes incoming
 * messages and runs the flows that cross features (open, create, rename, delete).
 * Ported from mobile-web/src/app/main.js; features never import each other, this does.
 *
 *   socket ──messages──▶ session ──▶ editor sync store   (text + write ordering)
 *                           │──────▶ tabs store           (open files)
 *                           │──────▶ git store            (over HTTP, not the socket)
 *                           │──────▶ run store            (run.* messages, history over HTTP)
 *                           │──────▶ explorer store       (file list)
 *                           └──────▶ connection store     (status pill, screens)
 */

/** Offered as chips in the New file sheet: the editor's languages first, then common text files. */
export const NEW_FILE_TYPES = ["py", "js", "ts", "java", "go", "json", "md", "txt", "html", "css"] as const;

export interface SessionDeps {
  /** For tests: a fake socket and file listing. */
  createSocket?: (options: SocketOptions) => Socket;
  fetchListing?: () => Promise<FileListing>;
  git?: GitApi;
  run?: RunApi;
  check?: Checker;
  tabs?: ReturnType<typeof createTabsStore>;
  url?: string;
}

export function createSession(token: string | null, deps: SessionDeps = {}) {
  const api = createApiClient(() => token);
  const connection = createConnectionStore();
  const explorer = createExplorerStore(deps.fetchListing ?? (() => fetchFiles(api)));
  const tabs = deps.tabs ?? createTabsStore();
  const git = createGitStore(deps.git ?? createGitApi(api));
  const check = deps.check ?? createChecker(api);
  // A checkout or pull changes the project's files: list them again. The open file's new text
  // arrives as an "external" on the socket like any change on the PC.
  let gitAt: string | null = null;
  git.store.subscribe(() => {
    const status = git.store.get().status;
    if (!status) return;
    const at = `${status.branch ?? ""}@${status.head ?? ""}`;
    if (gitAt !== null && at !== gitAt && explorer.store.get().status === "ready") void loadFiles();
    gitAt = at;
  });
  let socket: Socket | null = null;
  const sync = createSyncStore({
    send: (message) => socket?.send(message) ?? false,
    isReady: () => socket?.ready ?? false,
  });
  const run = createRunStore({
    api: deps.run ?? createRunApi(api),
    send: (message) => socket?.send(message) ?? false,
    notify: (message) => toast(message, { tone: "danger" }),
  });

  /** The open file came back from a merge with conflict markers: the Conflict screen shows. */
  const conflict = createStore<{ path: string | null }>({ path: null });

  let pendingRename: { from: string; to: string } | null = null;   // until "renamed" or "error"
  let pendingDelete: string | null = null;                         // until "deleted" or "error"
  let lastDir = "";                                                // default folder for New file

  const notConnected = () => toast("Not connected to your PC", { tone: "danger" });

  // ------------------------------------------------------------------ lifecycle
  function start() {
    if (!token) {
      connection.noToken();
      return;
    }
    socket = (deps.createSocket ?? createSocket)({
      url: deps.url ?? socketUrl(token),
      handlers: {
        onConnecting: connection.connecting,
        onOpen,
        onClose,
        onMessage: handleMessage,
      },
    });
    loadFiles();
  }

  function stop() {
    socket?.close();
    socket = null;
  }

  async function loadFiles() {
    await explorer.load();
    const { status, files } = explorer.store.get();
    if (status === "ready") tabs.keepOnly(files);
    if (explorer.store.get().unauthorized) {
      // The agent refused the token: the link was rotated. Only a new link helps.
      connection.unauthorized();
      clearToken();
      stop();
    }
  }

  function onOpen() {
    connection.opened();
    const path = sync.currentPath();
    if (path) {
      sync.resend();                                  // edits made while offline; the PC merges them
      socket?.send({ type: "open", path, resume: true });
    }
    if (explorer.store.get().status !== "ready") loadFiles();
    void run.resync();                                // runs went on without this phone
  }

  function onClose(retryAt: number) {
    if (pendingRename) {
      pendingRename = null;
      sync.releaseWrites();
      toast("Connection dropped during rename. Check the file list when it's back.", { tone: "danger" });
    }
    if (pendingDelete) {
      pendingDelete = null;
      sync.releaseWrites();
      toast("Connection dropped during delete. Check the file list when it's back.", { tone: "danger" });
    }
    run.disconnected();
    connection.closed(retryAt);
    // Never connected: maybe the link is wrong rather than the PC being off. Ask over HTTP.
    if (!connection.store.get().everConnected) loadFiles();
  }

  // ------------------------------------------------------------------ incoming
  function handleMessage(msg: AgentEvent) {
    const isOpenFile = "path" in msg && msg.path === sync.currentPath();
    switch (msg.type) {
      case "hello":
        connection.hello(msg);
        if (connection.store.get().status === "incompatible") stop();
        break;
      case "opened":
        if (!isOpenFile || sync.hasUnsavedEdits()) return;      // newer local text wins
        sync.replaceText(msg.content, msg.base);
        break;
      case "ack":
        if (sync.handleAck(msg)) {
          if (msg.conflicts) conflict.set({ path: msg.path });
          else toast("Merged with changes from your PC", { tag: "PC", tone: "ok" });
        }
        break;
      case "external":
        if (!isOpenFile) return;
        if (sync.hasUnsavedEdits()) {
          // The next write is merged with it. An agent older than 0.3 can't merge.
          if (!sync.merges()) toast("PC edited this file too. Your phone version will win.", { tone: "danger" });
          return;
        }
        sync.replaceText(msg.content, msg.base);
        toast("Updated from PC", { tag: "PC", tone: "ok" });
        break;
      case "renamed":
        finishRename(msg.from, msg.to);
        break;
      case "deleted":
        finishDelete(msg.path);
        break;
      case "made":
        explorer.addFolder(msg.path);
        lastDir = msg.path;                     // the next New file starts in it
        toast(`Created ${msg.path}/`, { tag: "PC", tone: "ok" });
        break;
      case "run.approval":
      case "run.start":
      case "run.output":
      case "run.exit":
        run.handleEvent(msg);
        break;
      case "error":
        if (msg.op === "run.start" || msg.op === "run.stop") {
          run.failed(msg.message);
          break;
        }
        if (msg.op === "rename" && pendingRename) {
          pendingRename = null;
          sync.releaseWrites();
        }
        if (msg.op === "delete" && pendingDelete) {
          pendingDelete = null;
          sync.releaseWrites();
        }
        toast(msg.message, { tone: "danger" });
        break;
      case "pong":
        break;
    }
  }

  // ------------------------------------------------------------------ actions
  /** False (with a message) when leaving the open file would lose edits. */
  function canLeave(): boolean {
    if (!sync.hasUnsavedEdits() || socket?.ready) return true;
    toast("Your last edits aren't on your PC yet. Reconnect before opening another file.", { tone: "danger" });
    return false;
  }

  function openFile(path: string, create = false) {
    const current = sync.currentPath();
    if (path !== current) {
      if (!canLeave()) {
        showView("edit");
        return;
      }
      sync.flushNow();
      if (current) tabs.remember(current, sync.store.get().text);
      tabs.open(path, current);
      sync.startSession(path);
      lastDir = dirName(path);
      socket?.send({ type: "open", path, create });
    }
    explorer.reveal(path);
    showView("edit");
  }

  /**
   * The editor's Run: the open file, with the last keystrokes saved first. They go on the same
   * socket ahead of run.start, and the agent handles one message at a time, so the run sees them.
   */
  function runOpenFile() {
    const path = sync.currentPath();
    if (!path) return;
    sync.flushNow();
    if (run.runFile(path)) showView("run");
  }

  /** Where a run failed: the file in the editor with the caret on that line. */
  function openAt(path: string, line: number) {
    openFile(path);
    if (sync.currentPath() === path) sync.goTo(line);
  }

  function closeTab(path: string) {
    if (path !== sync.currentPath()) {
      tabs.close(path);
      return;
    }
    if (!canLeave()) return;
    sync.flushNow();
    const next = tabs.close(path);
    if (next) openFile(next);
    else sync.endSession();
  }

  async function createFile(inFolder?: string) {
    const folder = inFolder ?? lastDir;
    const path = await askForPath({
      title: "New file",
      submitLabel: "Create",
      initial: folder ? `${folder}/` : "",
      types: NEW_FILE_TYPES,
      validate: (next) => {
        // Picking a type before typing a name leaves just ".py".
        const name = baseName(next);
        if (name.startsWith(".") && (NEW_FILE_TYPES as readonly string[]).includes(name.slice(1))) {
          return `Add a name before ${name}.`;
        }
        return explorer.hasFile(next) ? "A file with that name already exists." : "";
      },
    });
    if (!path) return;
    if (!socket?.ready) {
      notConnected();
      return;
    }
    explorer.addFile(path);
    openFile(path, true);
  }

  /** An empty folder on the PC. Once the PC confirms ("made"), New file starts in it. */
  async function createFolder(inFolder?: string) {
    const parent = inFolder ?? lastDir;
    const folder = await askForPath({
      title: "New folder",
      submitLabel: "Create",
      initial: parent ? `${parent}/` : "",
      folder: true,
      validate: (next) => {
        if (explorer.hasFolder(next)) return "That folder already exists.";
        if (explorer.hasFile(next)) return "A file already has that name.";
        return "";
      },
    });
    if (!folder) return;
    if (!socket?.send({ type: "mkdir", path: folder })) notConnected();
  }

  async function renameFile(path: string) {
    if (pendingRename || pendingDelete) return;
    if (!socket?.ready) {
      notConnected();
      return;
    }
    const to = await askForPath({
      title: "Rename file",
      submitLabel: "Rename",
      initial: path,
      select: nameStemRange(path),
      types: NEW_FILE_TYPES,                                // a chip swaps the extension
      validate: (next) => {
        if (next === path) return "That's already the file's name.";
        const name = baseName(next);
        if (name.startsWith(".") && (NEW_FILE_TYPES as readonly string[]).includes(name.slice(1))) {
          return `Add a name before ${name}.`;
        }
        const caseOnly = next.toLowerCase() === path.toLowerCase();
        if (!caseOnly && explorer.hasFile(next)) return "A file with that name already exists.";
        return "";
      },
    });
    if (!to) return;

    if (path === sync.currentPath()) sync.holdWrites();     // save pending edits under the old name first
    pendingRename = { from: path, to };
    if (!socket?.send({ type: "rename", path, to })) {
      pendingRename = null;
      sync.releaseWrites();
      notConnected();
    }
  }

  function finishRename(from: string, to: string) {
    const wasOpen = from === sync.currentPath();
    pendingRename = null;
    explorer.replaceFile(from, to);
    tabs.rename(from, to);
    sync.releaseWrites(wasOpen ? to : null);
    if (wasOpen) lastDir = dirName(to);
    toast(`Renamed to ${baseName(to)}`);
  }

  async function deleteFile(path: string) {
    if (pendingRename || pendingDelete) return;
    if (!socket?.ready) {
      notConnected();
      return;
    }
    const ok = await askToConfirm({
      title: "Delete file?",
      message: `${path} will be deleted from your PC. This can't be undone.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;

    if (path === sync.currentPath()) sync.holdWrites();     // no write may recreate it after the delete
    pendingDelete = path;
    if (!socket?.send({ type: "delete", path })) {
      pendingDelete = null;
      sync.releaseWrites();
      notConnected();
    }
  }

  function finishDelete(path: string) {
    const wasOpen = path === sync.currentPath();
    pendingDelete = null;
    explorer.removeFile(path);
    const next = tabs.close(path);
    if (wasOpen) {
      sync.endSession();                              // first, so releasing writes sends nothing
      if (next) openFile(next);
      else showView("files");
    }
    sync.releaseWrites();
    toast(`Deleted ${baseName(path)}`);
  }

  async function copyPath(path: string) {
    try {
      await navigator.clipboard.writeText(path);
      toast("Path copied");
    } catch {
      toast("Couldn't copy here. Long-press the name instead.", { tone: "danger" });
    }
  }

  function fileAction(action: FileAction, path: string) {
    switch (action) {
      case "open":
        return openFile(path);
      case "new-here":
        return createFile(dirName(path));
      case "rename":
        return renameFile(path);
      case "copy-path":
        return copyPath(path);
      case "delete":
        return deleteFile(path);
    }
  }

  function retry() {
    socket?.reconnectNow();
    if (explorer.store.get().status === "error") loadFiles();
  }

  /** Keep mine / Keep PC's on the Conflict screen: every marked place becomes that side, saved like typing. */
  function resolveConflict(keep: "phone" | "pc") {
    const { path, text } = sync.store.get();
    if (path && path === conflict.get().path) sync.rewrite(resolveConflicts(text, keep));
    conflict.set({ path: null });
    toast(keep === "phone" ? "Kept your version" : "Kept the PC's version", { tone: "ok" });
  }

  /** Don't lose the last keystrokes when the phone switches apps or locks. */
  function onHidden() {
    sync.flushNow();
  }

  return {
    connection,
    explorer,
    sync,
    tabs,
    git,
    run,
    /** The PC's syntax check (C and C++ since protocol 0.6, the other languages since 0.7). */
    check,
    conflict,
    resolveConflict,
    /** Compare line by line: back to the editor, where the markers are coloured. */
    closeConflict: () => conflict.set({ path: null }),
    start,
    stop() {
      cancelDialogs();
      stop();
    },
    openFile,
    openAt,
    runOpenFile,
    closeTab,
    createFile,
    createFolder,
    renameFile,
    deleteFile,
    fileAction,
    retry,
    onHidden,
    /** For tests and debugging. */
    get pending() {
      return { rename: pendingRename, delete: pendingDelete };
    },
  };
}

export type Session = ReturnType<typeof createSession>;
