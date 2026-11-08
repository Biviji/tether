/**
 * Sync state of the file open in the editor, and the debounced writes that keep
 * the PC up to date. No DOM: components subscribe with onSyncChange().
 *
 * seq      = id of the latest local edit. It only ever grows, so the PC can
 *            drop out-of-order writes.
 * ackedSeq = newest edit the PC confirmed it saved.
 * sentSeq  = newest edit we have sent.
 *
 * seq > ackedSeq means the phone has edits the PC hasn't saved yet.
 *
 * While a rename or delete of the open file is in flight, writes are held back:
 * a write sent with the old name afterwards would recreate the old file.
 */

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

const listeners = new Set();

export function initSync(socketApi, textGetter) {
  socket = socketApi;
  getText = textGetter;
}

/* ---------- Reading state ---------- */
export const currentPath = () => openPath;
export const hasUnsavedEdits = () => seq > ackedSeq;
export const isOnline = () => Boolean(socket?.ready);

/** Call fn() whenever the sync state may have changed. */
export function onSyncChange(fn) {
  listeners.add(fn);
}

export function notifySyncChange() {
  for (const fn of listeners) fn();
}

/* ---------- Session ---------- */
export function startSession(path) {
  openPath = path;
  seq = ackedSeq = sentSeq = counter; // a freshly opened file has nothing unsaved
  notifySyncChange();
}

export function endSession() {
  openPath = null;
  notifySyncChange();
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
  notifySyncChange();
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
  notifySyncChange();
}
