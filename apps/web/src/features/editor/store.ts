import { createStore } from "@/core/store/createStore";
import type { AckEvent, WriteMessage } from "@/core/socket/protocol";

/**
 * Sync state of the file open in the editor, and the debounced writes that keep the PC up
 * to date. Ported from mobile-web/src/features/editor/store.js with the same rules
 * (packages/protocol/PROTOCOL.md):
 *
 *   seq      id of the latest local edit. It only ever grows, so the PC can drop
 *            out-of-order writes. It keeps counting across files and renames.
 *   sentSeq  newest edit we have sent.
 *   ackedSeq newest edit the PC confirmed it saved.
 *
 * seq > ackedSeq means the phone has edits the PC hasn't saved yet.
 *
 * While a rename or delete of the open file is in flight, writes are held back: a write
 * sent with the old name afterwards would recreate the old file.
 *
 * No DOM: the editor component renders `text` and reports edits with edit().
 */

export const WRITE_DELAY_MS = 150;      // typing pause before we send to the PC

export interface SyncState {
  path: string | null;
  text: string;
  /** Bumps when the text is replaced from outside (opened, PC edit), so the editor redraws. */
  version: number;
  /** Has edits the PC hasn't confirmed. */
  unsaved: boolean;
  /** The file's contents have arrived from the PC (false between open and opened). */
  loaded: boolean;
}

export interface SyncDeps {
  /** Sends one message; returns false when offline (nothing was sent). */
  send(message: WriteMessage): boolean;
  isReady(): boolean;
  delayMs?: number;
}

export function createSyncStore({ send, isReady, delayMs = WRITE_DELAY_MS }: SyncDeps) {
  const store = createStore<SyncState>({ path: null, text: "", version: 0, unsaved: false, loaded: false });
  let counter = 0;
  let seq = 0;
  let sentSeq = 0;
  let ackedSeq = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let held = false;

  const refresh = () => store.set({ unsaved: seq > ackedSeq });
  const cancelTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  /** force = resend even if this seq was already sent (used after a reconnect). */
  function flushWrite(force: boolean) {
    const { path, text } = store.get();
    if (!path || held || !isReady()) return;
    if (!force && seq === sentSeq) return;
    if (send({ type: "write", path, content: text, seq })) sentSeq = seq;
  }

  function flushNow() {
    cancelTimer();
    flushWrite(false);
  }

  return {
    store,
    currentPath: () => store.get().path,
    hasUnsavedEdits: () => seq > ackedSeq,

    /** A file is being opened: nothing unsaved until the user types. */
    startSession(path: string) {
      cancelTimer();
      seq = ackedSeq = sentSeq = counter;
      store.set({ path, text: "", version: store.get().version + 1, unsaved: false, loaded: false });
    },

    endSession() {
      cancelTimer();
      seq = ackedSeq = sentSeq = counter;
      store.set({ path: null, text: "", version: store.get().version + 1, unsaved: false, loaded: false });
    },

    /** The user changed the text. */
    edit(text: string) {
      if (!store.get().path) return;
      seq = ++counter;
      store.set({ text });
      refresh();
      cancelTimer();
      timer = setTimeout(() => {
        timer = null;
        flushWrite(false);
      }, delayMs);
    },

    /** Text from the PC (opened, external). Newer local edits win, so callers check first. */
    replaceText(text: string) {
      store.set({ text, version: store.get().version + 1, loaded: true });
    },

    /** Send the pending edit now instead of waiting for the typing pause. */
    flushNow,

    /** After a reconnect: the phone's offline edits win, so send them even if sent before. */
    resend() {
      cancelTimer();
      if (seq > ackedSeq) flushWrite(true);
    },

    handleAck({ path, seq: acked }: AckEvent) {
      if (path === store.get().path && acked > ackedSeq) ackedSeq = acked;
      refresh();
    },

    /** Flush pending edits under the current name, then stop sending until releaseWrites(). */
    holdWrites() {
      flushNow();
      held = true;
    },

    /** Resume sending; pass the new name if the open file was renamed. */
    releaseWrites(renamedTo: string | null = null) {
      held = false;
      if (renamedTo && store.get().path) store.set({ path: renamedTo });
      flushNow();
    },

    get writesHeld() {
      return held;
    },
  };
}

export type SyncStore = ReturnType<typeof createSyncStore>;
