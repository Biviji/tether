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
 * Merging (PROTOCOL.md): `base` is the version of the last text taken over from the PC,
 * `saved` the last one known to be on its disk. Both go along with every write, so the PC
 * can merge it with its own changes.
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
  /** A line to put the caret on once the text is in, e.g. where a run failed. */
  goto: number | null;
}

export interface SyncDeps {
  /** Sends one message; returns false when offline (nothing was sent). */
  send(message: WriteMessage): boolean;
  isReady(): boolean;
  delayMs?: number;
}

/** crypto.randomUUID needs https, which a local network address doesn't have. */
function randomId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function createSyncStore({ send, isReady, delayMs = WRITE_DELAY_MS }: SyncDeps) {
  const store = createStore<SyncState>({ path: null, text: "", version: 0, unsaved: false, loaded: false, goto: null });
  let counter = 0;
  let seq = 0;
  let sentSeq = 0;
  let ackedSeq = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let held = false;
  const client = randomId();
  let base: string | null = null;
  let saved: string | null = null;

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
    const versions = base ? { base, saved: saved ?? base, client } : {};
    if (send({ type: "write", path, content: text, seq, ...versions })) sentSeq = seq;
  }

  /** Take over a text from the PC: what is typed next builds on it. */
  function adopt(text: string, version?: string) {
    base = saved = version ?? null;
    store.set({ text, version: store.get().version + 1, loaded: true });
  }

  /** The user changed the text. */
  function edit(text: string) {
    if (!store.get().path) return;
    seq = ++counter;
    store.set({ text });
    refresh();
    cancelTimer();
    timer = setTimeout(() => {
      timer = null;
      flushWrite(false);
    }, delayMs);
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
      base = saved = null;
      store.set({ path, text: "", version: store.get().version + 1, unsaved: false, loaded: false, goto: null });
    },

    endSession() {
      cancelTimer();
      seq = ackedSeq = sentSeq = counter;
      base = saved = null;
      store.set({ path: null, text: "", version: store.get().version + 1, unsaved: false, loaded: false, goto: null });
    },

    edit,

    /** Put the caret on `line` (1-based) of the open file, once its text is in. */
    goTo(line: number) {
      if (store.get().path) store.set({ goto: line });
    },

    /** The editor has put the caret there. */
    wentTo: () => store.set({ goto: null }),

    /**
     * The phone's own change made for the user, e.g. resolving conflicts: saved like typing,
     * and the editor redraws because it didn't come from a keystroke there.
     */
    rewrite(text: string) {
      edit(text);
      store.set({ version: store.get().version + 1 });
    },

    /** Text from the PC (opened, external). Newer local edits win, so callers check first. */
    replaceText: adopt,

    /** False with an agent older than protocol 0.3: there the phone's text wins. */
    merges: () => base !== null,

    /** Send the pending edit now instead of waiting for the typing pause. */
    flushNow,

    /** After a reconnect: send edits the PC hasn't confirmed, even if sent before. */
    resend() {
      cancelTimer();
      if (seq > ackedSeq) flushWrite(true);
    },

    /** Returns true if the PC merged the write with its own changes and the result is now shown. */
    handleAck({ path, seq: acked, base: version, content }: AckEvent): boolean {
      const { path: current, loaded } = store.get();
      let merged = false;
      if (path === current) {
        if (acked > ackedSeq) ackedSeq = acked;
        if (content === undefined) {
          if (version && base) saved = version;
        } else if (loaded && acked === seq) {
          adopt(content, version);
          merged = true;
        }
        // else: typed on since. The next write is merged again, so this result is not needed.
      }
      refresh();
      return merged;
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
