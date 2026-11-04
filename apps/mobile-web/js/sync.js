/**
 * Sync state for the file open in the editor.
 *
 * seq      = id of the latest local edit. It only ever grows, so the PC can
 *            drop out-of-order writes.
 * ackedSeq = newest edit the PC confirmed it saved.
 * sentSeq  = newest edit we have sent.
 *
 * seq > ackedSeq means the phone has edits the PC hasn't saved yet.
 *
 * While a rename of the open file is in flight, writes are held back: a write
 * sent with the old name after the rename would recreate the old file.
 */
import { $ } from "./ui.js";

const WRITE_DELAY_MS = 150; // typing pause before we send to the PC

let socket = null;
let getText = () => "";

let openPath = null;
let counter = 0;
let seq = 0;
let ackedSeq = 0;
let sentSeq = 0;
let writeTimer = null;
let writesHeld = false;

export function initSync(socketApi, textGetter) {
  socket = socketApi;
  getText = textGetter;
}

export const currentPath = () => openPath;
export const hasUnsavedEdits = () => seq > ackedSeq;

/* ---------- Session ---------- */
export function startSession(path) {
  openPath = path;
  seq = ackedSeq = sentSeq = counter; // a freshly opened file has nothing unsaved
  renderSyncState();
}

export function endSession() {
  openPath = null;
  renderSyncState();
}

/* ---------- Rename ---------- */
/** Flush pending edits under the current name, then stop sending until releaseWrites(). */
export function holdWrites() {
  flushNow();
  writesHeld = true;
}

/** Resume sending; pass the new name if the open file was renamed. */
export function releaseWrites(renamedTo = null) {
  writesHeld = false;
  if (renamedTo && openPath) openPath = renamedTo;
  flushNow();
}

/* ---------- Writes ---------- */
export function scheduleWrite() {
  seq = ++counter;
  renderSyncState();
  clearTimeout(writeTimer);
  writeTimer = setTimeout(() => flushWrite(false), WRITE_DELAY_MS);
}

/** Send the pending edit now instead of waiting for the typing pause. */
export function flushNow() {
  clearTimeout(writeTimer);
  flushWrite(false);
}

/** force = resend even if this seq was already sent (used after reconnect). */
export function flushWrite(force) {
  if (!openPath || !socket.ready || writesHeld) return;
  if (!force && seq === sentSeq) return;
  sentSeq = seq;
  socket.send({ type: "write", path: openPath, content: getText(), seq });
}

export function handleAck({ path, seq: acked }) {
  if (openPath && path === openPath && acked > ackedSeq) ackedSeq = acked;
  renderSyncState();
}

/* ---------- Status text ---------- */
export function renderSyncState() {
  const el = $("sync-state");
  if (!openPath) el.textContent = "—";
  else if (hasUnsavedEdits()) el.textContent = socket?.ready ? "saving…" : "offline — will sync";
  else el.textContent = "✓ on PC";
}
