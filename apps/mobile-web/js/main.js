/**
 * Entry point. Wires the modules together:
 *
 *   socket.js  ──messages──▶  main.js  ──▶  sync.js   (seq / ack bookkeeping)
 *                                  │──▶  editor.js (textarea)
 *                                  └──▶  files.js  (file list)
 *
 * Protocol: packages/protocol/PROTOCOL.md
 */
import { createSocket } from "./socket.js";
import { loadFiles, addFile, renderFileList } from "./files.js";
import { initEditor, getText, clearText, replaceText } from "./editor.js";
import {
  initSync, currentPath, hasUnsavedEdits, startSession, endSession,
  scheduleWrite, flushWrite, flushNow, handleAck, renderSyncState,
} from "./sync.js";
import { $, baseName, dirName, toast, showView, setConnection, fitToVisualViewport, showNotice } from "./ui.js";

const TOKEN = new URLSearchParams(location.search).get("t") || "";

if (!TOKEN) {
  showNotice("Open this page from the link or QR code shown on your PC.");
} else {
  start();
}

function start() {
  fitToVisualViewport();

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

      case "error":
        toast(msg.message, true);
        break;
    }
  }

  /* ---------- Actions ---------- */
  function openFile(path, create = false) {
    startSession(path);
    $("file-name").textContent = baseName(path);
    $("file-dir").textContent = dirName(path) || "/";
    clearText();
    showView("view-editor");
    socket.send({ type: "open", path, create });
  }

  function createFile() {
    const input = prompt("New file path (relative to project)", "leetcode/");
    const path = input?.trim().replace(/^\/+/, "");
    if (!path || path.endsWith("/")) return;
    addFile(path);
    openFile(path, true);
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
    refresh: () => loadFiles(TOKEN),
    new: createFile,
    back: closeFile,
  };

  // One delegated click handler for every [data-action] element.
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (el) actions[el.dataset.action]?.(el);
  });

  $("file-filter").addEventListener("input", renderFileList);

  // Don't lose the last keystrokes when the phone switches apps or locks.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flushNow();
  });

  loadFiles(TOKEN);
}
