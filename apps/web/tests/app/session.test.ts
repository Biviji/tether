import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/app/(app)/_session/session";
import { askForPath, askToConfirm } from "@/app/(app)/_shell/dialogs";
import { navigation, showView } from "@/app/(app)/_shell/navigation";
import { ApiError } from "@/core/api/client";
import type { AgentEvent, PhoneMessage } from "@/core/socket/protocol";
import type { Socket, SocketHandlers, SocketOptions } from "@/core/socket/socket";
import { WRITE_DELAY_MS } from "@/features/editor/store";
import { createTabsStore } from "@/features/editor/tabs";

vi.mock("@/app/(app)/_shell/dialogs", () => ({
  askForPath: vi.fn(),
  askToConfirm: vi.fn(),
  cancelDialogs: vi.fn(),
}));

class FakeSocket implements Socket {
  ready = false;
  sent: PhoneMessage[] = [];
  closed = false;
  constructor(readonly handlers: SocketHandlers) {}
  send(message: PhoneMessage) {
    if (!this.ready) return false;
    this.sent.push(message);
    return true;
  }
  reconnectNow = vi.fn();
  close() {
    this.closed = true;
    this.ready = false;
  }
  // test helpers
  open() {
    this.ready = true;
    this.handlers.onOpen();
  }
  drop(retryAt = 99) {
    this.ready = false;
    this.handlers.onClose(retryAt);
  }
  receive(event: AgentEvent) {
    this.handlers.onMessage(event);
  }
}

async function connected(files = ["a.py", "leetcode/1.py"]) {
  let socket!: FakeSocket;
  const listing = vi.fn(async () => ({ root: "tether", files }));
  const session = createSession("tok", {
    url: "ws://test",
    fetchListing: listing,
    createSocket: (options: SocketOptions) => (socket = new FakeSocket(options.handlers)),
    tabs: createTabsStore(null),
  });
  session.start();
  await vi.waitFor(() => expect(session.explorer.store.get().status).toBe("ready"));
  socket.open();
  socket.receive({ type: "hello", protocol: "0.2", agent: "0.1.0", root: "tether" });
  return { session, socket, listing };
}

const writes = (socket: FakeSocket) => socket.sent.filter((m) => m.type === "write");

describe("session", () => {
  beforeEach(() => {
    vi.mocked(askForPath).mockReset();
    vi.mocked(askToConfirm).mockReset();
    showView("files");
  });
  afterEach(() => vi.useRealTimers());

  it("shows the no-link screen without a token and opens no socket", () => {
    const createSocket = vi.fn();
    const session = createSession(null, { createSocket });
    session.start();
    expect(session.connection.store.get().status).toBe("no-token");
    expect(createSocket).not.toHaveBeenCalled();
  });

  it("stops and asks for a new link when the agent refuses the token", async () => {
    let socket!: FakeSocket;
    const session = createSession("old", {
      url: "ws://test",
      fetchListing: async () => {
        throw new ApiError(403, "This link has expired");
      },
      createSocket: (o) => (socket = new FakeSocket(o.handlers)),
    });
    session.start();
    await vi.waitFor(() => expect(session.connection.store.get().status).toBe("unauthorized"));
    expect(socket.closed).toBe(true);
  });

  it("opens a file, shows its text and switches to the editor", async () => {
    const { session, socket } = await connected();
    session.openFile("a.py");
    expect(socket.sent).toContainEqual({ type: "open", path: "a.py", create: false });
    expect(navigation.get().view).toBe("edit");
    socket.receive({ type: "opened", path: "a.py", content: "print(1)\n" });
    expect(session.sync.store.get()).toMatchObject({ path: "a.py", text: "print(1)\n", loaded: true });
  });

  it("ignores an opened for another file and keeps newer local text", async () => {
    const { session, socket } = await connected();
    session.openFile("a.py");
    socket.receive({ type: "opened", path: "other.py", content: "nope" });
    session.sync.edit("typed fast");
    socket.receive({ type: "opened", path: "a.py", content: "old" });
    expect(session.sync.store.get().text).toBe("typed fast");
  });

  it("takes PC edits when the phone has none, and keeps the phone's when it has", async () => {
    vi.useFakeTimers();
    const { session, socket } = await connected();
    session.openFile("a.py");
    socket.receive({ type: "opened", path: "a.py", content: "v1" });
    socket.receive({ type: "external", path: "a.py", content: "from pc" });
    expect(session.sync.store.get().text).toBe("from pc");

    session.sync.edit("from phone");
    socket.receive({ type: "external", path: "a.py", content: "pc again" });
    expect(session.sync.store.get().text).toBe("from phone");
  });

  it("shows a merge with the PC's changes", async () => {
    const { session, socket } = await connected();
    session.openFile("a.py");
    socket.receive({ type: "opened", path: "a.py", content: "v1", base: "B1" });
    session.sync.edit("mine");
    session.sync.flushNow();
    socket.receive({ type: "external", path: "a.py", content: "pc", base: "E1" });      // has unsaved edits: not taken
    expect(session.sync.store.get().text).toBe("mine");
    const { seq } = writes(socket)[0] as { seq: number };
    socket.receive({ type: "ack", path: "a.py", seq, base: "M1", content: "mine and pc", conflicts: 1 });
    expect(session.sync.store.get()).toMatchObject({ text: "mine and pc", unsaved: false });
    expect(session.conflict.get().path).toBe("a.py");                 // the Conflict screen shows
  });

  it("resolves a conflict to one side and saves it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { session, socket } = await connected();
    session.openFile("a.py");
    socket.receive({ type: "opened", path: "a.py", content: "v1", base: "B1" });
    session.sync.edit("mine");
    session.sync.flushNow();
    const { seq } = writes(socket)[0] as { seq: number };
    const merged = "top\n<<<<<<< phone\nmine\n=======\npc\n>>>>>>> PC\n";
    socket.receive({ type: "ack", path: "a.py", seq, base: "M1", content: merged, conflicts: 1 });
    session.resolveConflict("pc");
    expect(session.conflict.get().path).toBeNull();
    expect(session.sync.store.get().text).toBe("top\npc\n");
    vi.advanceTimersByTime(WRITE_DELAY_MS);
    expect(writes(socket).at(-1)).toMatchObject({ content: "top\npc\n", base: "M1" });
    vi.useRealTimers();
  });

  it("goes back to the editor to compare line by line", async () => {
    const { session, socket } = await connected();
    session.openFile("a.py");
    socket.receive({ type: "opened", path: "a.py", content: "v1", base: "B1" });
    session.sync.edit("mine");
    session.sync.flushNow();
    const { seq } = writes(socket)[0] as { seq: number };
    socket.receive({ type: "ack", path: "a.py", seq, base: "M1", content: "<<<<<<< phone\na\n=======\nb\n>>>>>>> PC", conflicts: 1 });
    session.closeConflict();
    expect(session.conflict.get().path).toBeNull();
    expect(session.sync.store.get().text).toContain("<<<<<<< phone");     // nothing was changed
  });

  it("doesn't leave a file whose edits the PC hasn't got while offline", async () => {
    const { session, socket } = await connected();
    session.openFile("a.py");
    socket.receive({ type: "opened", path: "a.py", content: "v1", base: "B1" });
    socket.drop();
    session.sync.edit("typed offline");
    session.openFile("leetcode/1.py");
    expect(session.sync.store.get()).toMatchObject({ path: "a.py", text: "typed offline" });
  });

  it("creates a file in the last folder and opens it", async () => {
    const { session, socket } = await connected();
    session.openFile("leetcode/1.py");
    vi.mocked(askForPath).mockResolvedValue("leetcode/2.py");
    await session.createFile();
    expect(vi.mocked(askForPath).mock.calls[0][0].initial).toBe("leetcode/");
    expect(session.explorer.hasFile("leetcode/2.py")).toBe(true);
    expect(socket.sent).toContainEqual({ type: "open", path: "leetcode/2.py", create: true });
  });

  it("starts a new file at the project root before any file is open", async () => {
    const { session } = await connected();
    vi.mocked(askForPath).mockResolvedValue(null);
    await session.createFile();
    expect(vi.mocked(askForPath).mock.calls[0][0].initial).toBe("");
  });

  it("refuses to create a name that exists", async () => {
    const { session } = await connected();
    vi.mocked(askForPath).mockResolvedValue(null);
    await session.createFile();
    expect(vi.mocked(askForPath).mock.calls[0][0].validate?.("a.py")).toMatch(/already exists/);
  });

  it("makes just the folder, and New file then starts in it", async () => {
    const { session, socket } = await connected();
    vi.mocked(askForPath).mockResolvedValueOnce("leetcode/arrays");
    await session.createFolder("leetcode");
    const folderAsk = vi.mocked(askForPath).mock.calls[0][0];
    expect(folderAsk).toMatchObject({ title: "New folder", folder: true, initial: "leetcode/" });
    expect(folderAsk.validate?.("leetcode/trees")).toBe("");
    expect(socket.sent).toContainEqual({ type: "mkdir", path: "leetcode/arrays" });
    expect(vi.mocked(askForPath)).toHaveBeenCalledOnce();                // no New file sheet

    socket.receive({ type: "made", path: "leetcode/arrays" });
    expect(session.explorer.hasFolder("leetcode/arrays")).toBe(true);
    expect(session.explorer.store.get().open.has("leetcode/arrays")).toBe(true);

    vi.mocked(askForPath).mockResolvedValueOnce(null);
    await session.createFile();
    expect(vi.mocked(askForPath).mock.calls[1][0].initial).toBe("leetcode/arrays/");
  });

  it("knows the empty folders the PC listed", async () => {
    const { session } = await connected();
    expect(session.explorer.hasFolder("empty")).toBe(false);
    const listed = createSession("tok", {
      url: "ws://test",
      fetchListing: async () => ({ root: "tether", files: ["a.py"], folders: ["empty"] }),
      createSocket: (options: SocketOptions) => new FakeSocket(options.handlers),
      tabs: createTabsStore(null),
    });
    await listed.explorer.load();
    expect(listed.explorer.hasFolder("empty")).toBe(true);
  });

  it("won't make a folder that already exists", async () => {
    const { session } = await connected();
    vi.mocked(askForPath).mockResolvedValue(null);
    await session.createFolder();
    const request = vi.mocked(askForPath).mock.calls[0][0];
    expect(request.validate?.("leetcode")).toBe("That folder already exists.");
    expect(request.validate?.("a.py")).toBe("A file already has that name.");
    expect(vi.mocked(askForPath)).toHaveBeenCalledOnce();     // cancelled: no New file sheet
  });

  it("offers file types and asks for a name when only a type was picked", async () => {
    const { session } = await connected();
    vi.mocked(askForPath).mockResolvedValue(null);
    await session.createFile();
    const request = vi.mocked(askForPath).mock.calls[0][0];
    expect(request.types).toContain("py");
    expect(request.validate?.("leetcode/.py")).toBe("Add a name before .py.");
    expect(request.validate?.(".env")).toBe("");
  });

  it("renames the open file: pending edits under the old name first, new ones after renamed", async () => {
    vi.useFakeTimers();
    const { session, socket } = await connected();
    session.openFile("a.py");
    socket.receive({ type: "opened", path: "a.py", content: "" });
    session.sync.edit("v1");

    vi.mocked(askForPath).mockResolvedValue("src/b.py");
    await session.renameFile("a.py");
    expect(socket.sent.slice(-2)).toEqual([
      { type: "write", path: "a.py", content: "v1", seq: 1 },
      { type: "rename", path: "a.py", to: "src/b.py" },
    ]);

    session.sync.edit("v2");                        // typed while the rename is in flight
    vi.advanceTimersByTime(WRITE_DELAY_MS * 3);
    expect(writes(socket)).toHaveLength(1);

    socket.receive({ type: "renamed", from: "a.py", to: "src/b.py" });
    expect(writes(socket)[1]).toEqual({ type: "write", path: "src/b.py", content: "v2", seq: 2 });
    expect(session.explorer.store.get().files).toEqual(["leetcode/1.py", "src/b.py"]);
    expect(session.sync.currentPath()).toBe("src/b.py");
  });

  it("selects the name without its extension when renaming", async () => {
    const { session } = await connected();
    vi.mocked(askForPath).mockResolvedValue(null);
    await session.renameFile("leetcode/1.py");
    const request = vi.mocked(askForPath).mock.calls[0][0];
    expect(request.select).toEqual([9, 10]);
    expect(request.validate?.("leetcode/1.py")).toMatch(/already the file's name/);
    expect(request.validate?.("a.py")).toMatch(/already exists/);
    expect(request.validate?.("LEETCODE/1.py")).toBe("");      // changing only the case is fine
  });

  it("offers file types when renaming, but not a bare type", async () => {
    const { session } = await connected();
    vi.mocked(askForPath).mockResolvedValue(null);
    await session.renameFile("leetcode/1.py");
    const request = vi.mocked(askForPath).mock.calls[0][0];
    expect(request.types).toContain("java");
    expect(request.validate?.("leetcode/.java")).toBe("Add a name before .java.");
    expect(request.validate?.("leetcode/1.java")).toBe("");
  });

  it("resumes writing under the old name when the rename fails", async () => {
    vi.useFakeTimers();
    const { session, socket } = await connected();
    session.openFile("a.py");
    vi.mocked(askForPath).mockResolvedValue("leetcode/1.py");
    await session.renameFile("a.py");
    session.sync.edit("x");
    socket.receive({ type: "error", code: "conflict", message: "A file with that name already exists", op: "rename" });
    expect(session.pending.rename).toBeNull();
    expect(writes(socket).at(-1)).toMatchObject({ path: "a.py", content: "x" });
  });

  it("deletes the open file after confirming, and nothing writes it back", async () => {
    vi.useFakeTimers();
    const { session, socket } = await connected();
    session.openFile("a.py");
    vi.mocked(askToConfirm).mockResolvedValue(true);
    await session.deleteFile("a.py");
    expect(socket.sent.at(-1)).toEqual({ type: "delete", path: "a.py" });

    session.sync.edit("late keystroke");
    socket.receive({ type: "deleted", path: "a.py" });
    vi.advanceTimersByTime(WRITE_DELAY_MS * 3);
    expect(writes(socket)).toEqual([]);
    expect(session.explorer.hasFile("a.py")).toBe(false);
    expect(session.sync.currentPath()).toBeNull();
    expect(navigation.get().view).toBe("files");
  });

  it("keeps a tab per opened file and closes them in place", async () => {
    const { session, socket } = await connected(["a.py", "b.py", "c.py"]);
    const tabs = () => session.tabs.store.get().paths;
    session.openFile("a.py");
    session.openFile("c.py");
    session.openFile("a.py");
    session.openFile("b.py");                                     // after the current one
    expect(tabs()).toEqual(["a.py", "b.py", "c.py"]);

    session.closeTab("a.py");                                      // not the open one: nothing else changes
    expect(session.sync.currentPath()).toBe("b.py");
    session.closeTab("b.py");                                      // the open one: its neighbour opens
    expect(session.sync.currentPath()).toBe("c.py");
    expect(socket.sent.at(-1)).toEqual({ type: "open", path: "c.py", create: false });
    session.closeTab("c.py");
    expect(session.sync.currentPath()).toBeNull();
    expect(tabs()).toEqual([]);
  });

  it("won't close the open tab while its edits can't reach the PC", async () => {
    const { session, socket } = await connected(["a.py", "b.py"]);
    session.openFile("a.py");
    session.openFile("b.py");
    socket.receive({ type: "opened", path: "b.py", content: "", base: "v1" });
    session.sync.edit("unsent");
    socket.drop();
    session.closeTab("b.py");
    expect(session.tabs.store.get().paths).toEqual(["a.py", "b.py"]);
    expect(session.sync.currentPath()).toBe("b.py");
  });

  it("follows renames and deletes, and forgets files the PC no longer has", async () => {
    const { session, socket } = await connected(["a.py", "b.py"]);
    session.openFile("a.py");
    session.openFile("b.py");
    socket.receive({ type: "renamed", from: "a.py", to: "z.py" });
    expect(session.tabs.store.get().paths).toEqual(["z.py", "b.py"]);

    vi.mocked(askToConfirm).mockResolvedValue(true);
    await session.deleteFile("b.py");
    socket.receive({ type: "deleted", path: "b.py" });
    expect(session.tabs.store.get().paths).toEqual(["z.py"]);
    expect(session.sync.currentPath()).toBe("z.py");               // the next tab opens

    const storage = new Map<string, string>([["tether.tabs", JSON.stringify(["gone.py", "x.py"])]]);
    const kept = createTabsStore({ getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => void storage.set(k, v) });
    const restarted = createSession("tok", { tabs: kept, fetchListing: async () => ({ root: "p", files: ["x.py"] }), createSocket: (o) => new FakeSocket(o.handlers) });
    restarted.start();
    await vi.waitFor(() => expect(kept.store.get().paths).toEqual(["x.py"]));
    expect(storage.get("tether.tabs")).toBe(JSON.stringify(["x.py"]));
  });

  it("does nothing when the delete is cancelled", async () => {
    const { session, socket } = await connected();
    vi.mocked(askToConfirm).mockResolvedValue(false);
    await session.deleteFile("a.py");
    expect(socket.sent.some((m) => m.type === "delete")).toBe(false);
  });

  it("allows one rename or delete at a time", async () => {
    const { session } = await connected();
    vi.mocked(askForPath).mockResolvedValue("b.py");
    await session.renameFile("a.py");
    await session.deleteFile("leetcode/1.py");
    expect(askToConfirm).not.toHaveBeenCalled();
  });

  it("refuses to rename or delete while offline", async () => {
    const { session, socket } = await connected();
    socket.drop();
    await session.renameFile("a.py");
    await session.deleteFile("a.py");
    expect(askForPath).not.toHaveBeenCalled();
    expect(askToConfirm).not.toHaveBeenCalled();
  });

  it("releases held writes when the connection drops mid-rename", async () => {
    const { session, socket } = await connected();
    session.openFile("a.py");
    vi.mocked(askForPath).mockResolvedValue("b.py");
    await session.renameFile("a.py");
    socket.drop();
    expect(session.pending.rename).toBeNull();
    expect(session.sync.writesHeld).toBe(false);
  });

  it("goes offline, then resends offline edits and reopens the file on reconnect", async () => {
    vi.useFakeTimers();
    const { session, socket } = await connected();
    session.openFile("a.py");
    socket.receive({ type: "opened", path: "a.py", content: "" });
    socket.drop(5000);
    expect(session.connection.store.get()).toMatchObject({ status: "offline", retryAt: 5000 });

    session.sync.edit("typed on the train");
    vi.advanceTimersByTime(WRITE_DELAY_MS);
    socket.sent = [];
    socket.open();
    expect(socket.sent).toEqual([
      { type: "write", path: "a.py", content: "typed on the train", seq: 1 },
      { type: "open", path: "a.py", resume: true },
    ]);
    expect(session.connection.store.get().status).toBe("online");
  });

  it("stops talking to an agent with a newer protocol major", async () => {
    const { session, socket } = await connected();
    socket.receive({ type: "hello", protocol: "1.0", agent: "2.0.0", root: "tether" });
    expect(session.connection.store.get().status).toBe("incompatible");
    expect(socket.closed).toBe(true);
  });

  it("retries now and reloads a list that failed", async () => {
    let fail = true;
    let socket!: FakeSocket;
    const session = createSession("tok", {
      url: "ws://test",
      fetchListing: async () => {
        if (fail) throw new ApiError(0, "Can't reach your PC");
        return { root: "p", files: ["x.py"] };
      },
      createSocket: (o) => (socket = new FakeSocket(o.handlers)),
    });
    session.start();
    await vi.waitFor(() => expect(session.explorer.store.get().status).toBe("error"));
    fail = false;
    session.retry();
    expect(socket.reconnectNow).toHaveBeenCalled();
    await vi.waitFor(() => expect(session.explorer.store.get().files).toEqual(["x.py"]));
  });
});

describe("session and git", () => {
  it("lists the files again after a checkout or pull moves HEAD", async () => {
    const status = { repo: "tether", branch: "main", head: "aaaaaaa", upstream: null, ahead: 0, behind: 0, remote: null, default: true, files: [] };
    const api = {
      status: vi.fn(async () => status),
      checkout: vi.fn(async () => ({ ...status, branch: "dev", head: "bbbbbbb" })),
      log: vi.fn(async () => ({ commits: [] })),
    };
    let socket!: FakeSocket;
    const listing = vi.fn(async () => ({ root: "tether", files: ["a.py"] }));
    const session = createSession("tok", {
      url: "ws://test",
      fetchListing: listing,
      createSocket: (options: SocketOptions) => (socket = new FakeSocket(options.handlers)),
      tabs: createTabsStore(null),
      git: api as never,
    });
    session.start();
    await vi.waitFor(() => expect(session.explorer.store.get().status).toBe("ready"));
    socket.open();
    await session.git.refresh();
    await session.git.refresh();                       // same HEAD: nothing to reload
    expect(listing).toHaveBeenCalledTimes(1);
    await session.git.checkout("dev");
    await vi.waitFor(() => expect(listing).toHaveBeenCalledTimes(2));
  });
});

describe("session and runs", () => {
  beforeEach(() => showView("edit"));

  it("routes run messages to the run store", async () => {
    const { session, socket } = await connected();
    socket.receive({ type: "run.start", id: "r", command: "python a.py", cwd: ".", started: "2026-11-29T10:00:00Z" });
    socket.receive({ type: "run.output", id: "r", data: "hi\n", at: 0 });
    expect(session.run.store.get()).toMatchObject({ current: "r", output: { r: { text: "hi\n", at: 0 } } });
  });

  it("the editor's Run saves the last keystrokes, then runs the file and shows the Run tab", async () => {
    const { session, socket } = await connected();
    session.openFile("a.py");
    socket.receive({ type: "opened", path: "a.py", content: "" });
    session.sync.edit("print(2)\n");
    session.runOpenFile();
    const [write, start] = socket.sent.slice(-2);
    expect(write).toMatchObject({ type: "write", path: "a.py", content: "print(2)\n" });
    expect(start).toMatchObject({ type: "run.start", kind: "file", path: "a.py" });
    expect(navigation.get().view).toBe("run");
  });

  it("opens the file a run failed in, at that line", async () => {
    const { session, socket } = await connected();
    session.openAt("leetcode/1.py", 7);
    expect(socket.sent).toContainEqual({ type: "open", path: "leetcode/1.py", create: false });
    expect(session.sync.store.get()).toMatchObject({ path: "leetcode/1.py", goto: 7 });
    expect(navigation.get().view).toBe("edit");
  });
});
