/**
 * Entry point. Wires the modules together:
 *
 *   socket.js  ──messages──▶  main.js  ──▶  sync.js   (seq / ack bookkeeping)
 *                                  │──▶  editor.js (textarea)
 *                                  │──▶  files.js  (file list)
 *                                  └──▶  dialog.js (New / Rename path prompt)
 *
 * Protocol: packages/protocol/PROTOCOL.md
 */
import { createSocket } from "./socket.js";
import { loadFiles, addFile, hasFile, replaceFile, renderFileList } from "./files.js";
import { initEditor, getText, clearText, replaceText } from "./editor.js";
import {
  initSync, currentPath, hasUnsavedEdits, startSession, endSession,
  scheduleWrite, flushWrite, flushNow, handleAck, renderSyncState,
  holdWrites, releaseWrites,
} from "./sync.js";
import { askForPath, cancelPathDialog } from "./dialog.js";
import { $, baseName, dirName, toast, showView, setConnection, fitToVisualViewport, showNotice } from "./ui.js";

const TOKEN = new URLSearchParams(location.search).get("t") || "";
const DEFAULT_NEW_FILE_DIR = "leetcode/";

if (!TOKEN) {
  showNotice("Open this page from the link or QR code shown on your PC.");
} else {
  start();
}

function start() {
  fitToVisualViewport();

  let pendingRename = null; // { from, to } until the PC answers "renamed" or "error"
  let lastDir = "";         // folder of the last opened file, the default for "New"

  const socket = createSocket(TOKEN, {
    onConnecting: () => setConnection("connecting…", "warn"),
    onOpen: () => {
      setConnection("PC connected", "ok");
      const path = currentPath();
      if (path) {
        if (hasUnsavedEdits()) flushWrite(true); // phone edits made while offline win
        socket.send({ type: "open", path, resume: true });
      }
      renderSyncState();
    },
    onClose: () => {
      if (pendingRename) {
        pendingRename = null;
        releaseWrites();
        toast("Connection dropped during rename. Refresh to check the result.", true);
      }
      setConnection("offline", "bad");
      renderSyncState();
    },
    onMessage: handleMessage,
  });

  initSync(socket, getText);
  initEditor({ onEdit: scheduleWrite, getPath: currentPath });

  /* ---------- Incoming messages ---------- */
  function handleMessage(msg) {
    const isOpenFile = msg.path && msg.path === currentPath();

    switch (msg.type) {
      case "opened":
        if (!isOpenFile || hasUnsavedEdits()) return; // newer local text wins
        replaceText(msg.content);
        renderSyncState();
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

      case "error":
        if (msg.op === "rename" && pendingRename) {
          pendingRename = null;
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
    showView("view-editor");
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
    if (pendingRename) return;
    if (!socket.ready) {
      toast("Not connected to your PC", true);
      return;
    }

    // Pre-select the file name without its extension, the part people usually change.
    const name = baseName(path);
    const nameStart = path.length - name.length;
    const dot = name.lastIndexOf(".");
    const nameEnd = dot > 0 ? nameStart + dot : path.length;

    const to = await askForPath({
      title: "Rename file",
      submitLabel: "Rename",
      initial: path,
      select: [nameStart, nameEnd],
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

  function closeFile() {
    flushNow();
    socket.send({ type: "close" });
    endSession();
    showView("view-files");
    renderFileList();
  }

  const actions = {
    open: (el) => openFile(el.dataset.path),
    rename: (el) => renameFile(el.dataset.path),
    "rename-current": () => currentPath() && renameFile(currentPath()),
    refresh: () => loadFiles(TOKEN),
    new: createFile,
    back: closeFile,
    "dialog-cancel": cancelPathDialog,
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

  loadFiles(TOKEN);
}
