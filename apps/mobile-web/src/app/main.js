/**
 * Application entry point: creates the services, wires the features together
 * and routes incoming agent messages and UI actions.
 *
 *   services/socketClient ──messages──▶ app/main ──▶ features/editor   (text + sync state)
 *                                            │──▶ features/explorer (file list)
 *                                            │──▶ features/connections (status pill)
 *                                            └──▶ shared/components (dialog, toast)
 *
 * Features don't import each other; cross-feature flows (open, create, rename, delete)
 * live here. Protocol: packages/protocol/PROTOCOL.md
 */
import { showView } from "./router.js";
import { createApiClient } from "../services/apiClient.js";
import { createSocket } from "../services/socketClient.js";

import { loadFiles, renderFileList } from "../features/explorer/explorer.js";
import { addFile, hasFile, removeFile, replaceFile } from "../features/explorer/store.js";
import { initEditor, getText, clearText, replaceText } from "../features/editor/components/CodeEditor.js";
import { initKeybar } from "../features/editor/components/Keybar.js";
import { renderSyncStatus } from "../features/editor/components/StatusBar.js";
import {
  initSync, currentPath, hasUnsavedEdits, isOnline, onSyncChange, notifySyncChange,
  startSession, endSession, scheduleWrite, flushWrite, flushNow, handleAck,
  holdWrites, releaseWrites,
} from "../features/editor/store.js";
import { renderConnectionStatus } from "../features/connections/components/ConnectionStatus.js";

import { askForPath, cancelPathDialog } from "../shared/components/PathDialog.js";
import { askToConfirm, cancelConfirmDialog } from "../shared/components/ConfirmDialog.js";
import { toast } from "../shared/components/Toast.js";
import { showNotice } from "../shared/components/Notice.js";
import { $ } from "../shared/utils/dom.js";
import { baseName, dirName, nameStemRange } from "../shared/utils/paths.js";
import { fitToVisualViewport } from "../shared/utils/viewport.js";

const TOKEN = new URLSearchParams(location.search).get("t") || "";
const DEFAULT_NEW_FILE_DIR = "leetcode/";

if (!TOKEN) {
  showNotice("Open this page from the link or QR code shown on your PC.");
} else {
  start();
}

function start() {
  fitToVisualViewport();

  const api = createApiClient(TOKEN);
  let pendingRename = null; // { from, to } until the PC answers "renamed" or "error"
  let pendingDelete = null; // path, until the PC answers "deleted" or "error"
  let lastDir = "";         // folder of the last opened file, the default for "New"

  const socket = createSocket(TOKEN, {
    onConnecting: () => renderConnectionStatus("connecting…", "warn"),
    onOpen: () => {
      renderConnectionStatus("PC connected", "ok");
      const path = currentPath();
      if (path) {
        if (hasUnsavedEdits()) flushWrite(true); // phone edits made while offline win
        socket.send({ type: "open", path, resume: true });
      }
      notifySyncChange();
    },
    onClose: () => {
      if (pendingRename) {
        pendingRename = null;
        releaseWrites();
        toast("Connection dropped during rename. Refresh to check the result.", true);
      }
      if (pendingDelete) {
        pendingDelete = null;
        releaseWrites();
        toast("Connection dropped during delete. Refresh to check the result.", true);
      }
      renderConnectionStatus("offline", "bad");
      notifySyncChange();
    },
    onMessage: handleMessage,
  });

  initSync(socket, getText);
  onSyncChange(() => renderSyncStatus({ path: currentPath(), unsaved: hasUnsavedEdits(), online: isOnline() }));
  initEditor({ onEdit: scheduleWrite, getPath: currentPath });
  initKeybar();

  /* ---------- Incoming messages ---------- */
  function handleMessage(msg) {
    const isOpenFile = msg.path && msg.path === currentPath();

    switch (msg.type) {
      case "opened":
        if (!isOpenFile || hasUnsavedEdits()) return; // newer local text wins
        replaceText(msg.content);
        notifySyncChange();
        break;

      case "ack":
        handleAck(msg);
        break;

      case "external":
        if (!isOpenFile) return;
        if (hasUnsavedEdits()) {
          toast("PC edited this file too — your phone version will win", true);
          return;
        }
        replaceText(msg.content);
        toast("Updated from PC");
        break;

      case "renamed":
        finishRename(msg.from, msg.to);
        break;

      case "deleted":
        finishDelete(msg.path);
        break;

      case "error":
        if (msg.op === "rename" && pendingRename) {
          pendingRename = null;
          releaseWrites();
        }
        if (msg.op === "delete" && pendingDelete) {
          pendingDelete = null;
          releaseWrites();
        }
        toast(msg.message, true);
        break;
    }
  }

  /* ---------- Actions ---------- */
  function showFileHeader(path) {
    $("file-name").textContent = baseName(path);
    $("file-dir").textContent = dirName(path) || "/";
  }

  function openFile(path, create = false) {
    startSession(path);
    lastDir = dirName(path);
    showFileHeader(path);
    clearText();
    showView("editor");
    socket.send({ type: "open", path, create });
  }

  async function createFile() {
    const path = await askForPath({
      title: "New file",
      submitLabel: "Create",
      initial: lastDir ? `${lastDir}/` : DEFAULT_NEW_FILE_DIR,
    });
    if (!path) return;
    addFile(path);
    openFile(path, true);
  }

  async function renameFile(path) {
    if (pendingRename || pendingDelete) return;
    if (!socket.ready) {
      toast("Not connected to your PC", true);
      return;
    }

    const to = await askForPath({
      title: "Rename file",
      submitLabel: "Rename",
      initial: path,
      select: nameStemRange(path),
      validate: (next) => {
        if (next === path) return "That's already the file's name.";
        const caseOnly = next.toLowerCase() === path.toLowerCase();
        if (!caseOnly && hasFile(next)) return "A file with that name already exists.";
        return "";
      },
    });
    if (!to) return;

    if (path === currentPath()) holdWrites(); // save pending edits under the old name first
    pendingRename = { from: path, to };
    if (!socket.send({ type: "rename", path, to })) {
      pendingRename = null;
      releaseWrites();
      toast("Not connected to your PC", true);
    }
  }

  function finishRename(from, to) {
    const wasOpen = from === currentPath();
    pendingRename = null;
    replaceFile(from, to);
    releaseWrites(wasOpen ? to : null);
    if (wasOpen) {
      lastDir = dirName(to);
      showFileHeader(to);
    }
    renderFileList();
    toast(`Renamed to ${baseName(to)}`);
  }

  async function deleteFile(path) {
    if (pendingRename || pendingDelete) return;
    if (!socket.ready) {
      toast("Not connected to your PC", true);
      return;
    }

    const ok = await askToConfirm({
      title: "Delete file?",
      message: `${path} will be deleted from your PC. This can't be undone.`,
      confirmLabel: "Delete",
    });
    if (!ok) return;

    if (path === currentPath()) holdWrites(); // no write may recreate it after the delete
    pendingDelete = path;
    if (!socket.send({ type: "delete", path })) {
      pendingDelete = null;
      releaseWrites();
      toast("Not connected to your PC", true);
    }
  }

  function finishDelete(path) {
    const wasOpen = path === currentPath();
    pendingDelete = null;
    removeFile(path);
    if (wasOpen) {
      endSession();   // first, so releasing writes sends nothing
      showView("files");
    }
    releaseWrites();
    renderFileList();
    toast(`Deleted ${baseName(path)}`);
  }

  function closeFile() {
    flushNow();
    socket.send({ type: "close" });
    endSession();
    showView("files");
    renderFileList();
  }

  const actions = {
    open: (el) => openFile(el.dataset.path),
    rename: (el) => renameFile(el.dataset.path),
    "rename-current": () => currentPath() && renameFile(currentPath()),
    delete: (el) => deleteFile(el.dataset.path),
    "delete-current": () => currentPath() && deleteFile(currentPath()),
    refresh: () => loadFiles(api),
    new: createFile,
    back: closeFile,
    "dialog-cancel": cancelPathDialog,
    "confirm-cancel": cancelConfirmDialog,
  };

  // One delegated click handler for every [data-action] element.
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (el && Object.hasOwn(actions, el.dataset.action)) actions[el.dataset.action](el);
  });

  $("file-filter").addEventListener("input", renderFileList);

  // Don't lose the last keystrokes when the phone switches apps or locks.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flushNow();
  });

  loadFiles(api);
}
