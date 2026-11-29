import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WriteMessage } from "@/core/socket/protocol";
import { createSyncStore, WRITE_DELAY_MS } from "@/features/editor/store";

function setup() {
  const sent: WriteMessage[] = [];
  let ready = true;
  const sync = createSyncStore({
    send: (m) => {
      if (!ready) return false;
      sent.push(m);
      return true;
    },
    isReady: () => ready,
  });
  return {
    sync,
    sent,
    setReady: (value: boolean) => (ready = value),
    ack: (path: string, seq: number) => sync.handleAck({ type: "ack", path, seq }),
  };
}

describe("sync store", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waits for a typing pause, then sends the whole file once", () => {
    const { sync, sent } = setup();
    sync.startSession("a.py");
    sync.replaceText("x");
    sync.edit("x1");
    sync.edit("x12");
    vi.advanceTimersByTime(WRITE_DELAY_MS - 1);
    expect(sent).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(sent).toEqual([{ type: "write", path: "a.py", content: "x12", seq: 2 }]);
  });

  it("is unsaved until the PC acknowledges the newest edit", () => {
    const { sync, ack } = setup();
    sync.startSession("a.py");
    sync.edit("1");
    sync.edit("12");
    expect(sync.store.get().unsaved).toBe(true);
    ack("a.py", 1);                                  // an older edit: still unsaved
    expect(sync.store.get().unsaved).toBe(true);
    ack("a.py", 2);
    expect(sync.store.get().unsaved).toBe(false);
  });

  it("keeps seq growing across files, so the PC can drop late writes", () => {
    const { sync, sent } = setup();
    sync.startSession("a.py");
    sync.edit("a");
    sync.flushNow();
    sync.startSession("b.py");
    expect(sync.store.get().unsaved).toBe(false);    // a fresh file has nothing unsaved
    sync.edit("b");
    sync.flushNow();
    expect(sent.map((m) => [m.path, m.seq])).toEqual([["a.py", 1], ["b.py", 2]]);
  });

  it("ignores an ack for another file", () => {
    const { sync, ack } = setup();
    sync.startSession("a.py");
    sync.edit("x");
    ack("old.py", 99);
    expect(sync.store.get().unsaved).toBe(true);
  });

  it("does not resend what was already sent", () => {
    const { sync, sent } = setup();
    sync.startSession("a.py");
    sync.edit("x");
    sync.flushNow();
    sync.flushNow();
    expect(sent).toHaveLength(1);
  });

  describe("rename and delete of the open file", () => {
    it("flushes pending edits under the old name, holds new ones, then sends them under the new name", () => {
      const { sync, sent } = setup();
      sync.startSession("a.py");
      sync.edit("v2");
      sync.holdWrites();                              // the user confirmed a rename
      expect(sent).toEqual([{ type: "write", path: "a.py", content: "v2", seq: 1 }]);

      sync.edit("v3");                                // typing while the rename is in flight
      vi.advanceTimersByTime(WRITE_DELAY_MS * 4);
      expect(sent).toHaveLength(1);                   // held: it would recreate a.py

      sync.releaseWrites("src/b.py");                 // the PC answered "renamed"
      expect(sync.currentPath()).toBe("src/b.py");
      expect(sent[1]).toEqual({ type: "write", path: "src/b.py", content: "v3", seq: 2 });
    });

    it("sends nothing after a delete of the open file", () => {
      const { sync, sent } = setup();
      sync.startSession("a.py");
      sync.holdWrites();
      sync.edit("late");
      sync.endSession();                              // "deleted" arrived: end first ...
      sync.releaseWrites();                           // ... so releasing sends nothing
      vi.advanceTimersByTime(WRITE_DELAY_MS * 4);
      expect(sent).toEqual([]);
      expect(sync.store.get()).toMatchObject({ path: null, unsaved: false });
    });

    it("resumes under the old name when the rename failed", () => {
      const { sync, sent } = setup();
      sync.startSession("a.py");
      sync.holdWrites();
      sync.edit("x");
      sync.releaseWrites();                           // "error" with op "rename"
      expect(sent).toEqual([{ type: "write", path: "a.py", content: "x", seq: 1 }]);
    });
  });

  describe("offline", () => {
    it("keeps edits while offline and resends them after reconnecting", () => {
      const { sync, sent, setReady, ack } = setup();
      sync.startSession("a.py");
      sync.edit("sent but never acked");
      sync.flushNow();
      setReady(false);
      sync.edit("typed offline");
      vi.advanceTimersByTime(WRITE_DELAY_MS);
      expect(sent).toHaveLength(1);
      expect(sync.store.get().unsaved).toBe(true);

      setReady(true);
      sync.resend();
      expect(sent[1]).toEqual({ type: "write", path: "a.py", content: "typed offline", seq: 2 });
      ack("a.py", 2);
      expect(sync.store.get().unsaved).toBe(false);
    });

    it("resends an edit that was sent but lost with the connection", () => {
      const { sync, sent } = setup();
      sync.startSession("a.py");
      sync.edit("x");
      sync.flushNow();
      sync.resend();                                   // no ack came back before the drop
      expect(sent.map((m) => m.seq)).toEqual([1, 1]);
    });

    it("has nothing to resend once everything is acknowledged", () => {
      const { sync, sent, ack } = setup();
      sync.startSession("a.py");
      sync.edit("x");
      sync.flushNow();
      ack("a.py", 1);
      sync.resend();
      expect(sent).toHaveLength(1);
    });
  });

  it("marks text from the PC as a replacement the editor must redraw", () => {
    const { sync } = setup();
    sync.startSession("a.py");
    const before = sync.store.get().version;
    sync.replaceText("from pc");
    expect(sync.store.get()).toMatchObject({ text: "from pc", loaded: true, unsaved: false });
    expect(sync.store.get().version).toBe(before + 1);
  });

  describe("merging with the PC", () => {
    it("says which text it builds on: the one taken over, and the one last saved", () => {
      const { sync, sent } = setup();
      sync.startSession("a.py");
      sync.replaceText("v1", "B1");
      sync.edit("v1 a");
      sync.flushNow();
      expect(sent[0]).toMatchObject({ base: "B1", saved: "B1" });
      sync.handleAck({ type: "ack", path: "a.py", seq: 1, base: "S1" });
      sync.edit("v1 ab");
      sync.flushNow();
      expect(sent[1]).toMatchObject({ base: "B1", saved: "S1", client: sent[0].client });
      expect(sent[0].client).toBeTruthy();
    });

    it("takes over a merged text when nothing was typed since", () => {
      const { sync, sent } = setup();
      sync.startSession("a.py");
      sync.replaceText("v1", "B1");
      sync.edit("mine");
      sync.flushNow();
      expect(sync.handleAck({ type: "ack", path: "a.py", seq: 1, base: "M1", content: "mine + pc", conflicts: 0 })).toBe(true);
      expect(sync.store.get()).toMatchObject({ text: "mine + pc", unsaved: false });
      sync.edit("mine + pc!");
      sync.flushNow();
      expect(sent[1]).toMatchObject({ base: "M1", saved: "M1" });
    });

    it("keeps what was typed since, and the versions it really builds on", () => {
      const { sync, sent } = setup();
      sync.startSession("a.py");
      sync.replaceText("v1", "B1");
      sync.edit("mine");
      sync.flushNow();
      sync.edit("mine, typed on");
      expect(sync.handleAck({ type: "ack", path: "a.py", seq: 1, base: "M1", content: "mine + pc", conflicts: 0 })).toBe(false);
      expect(sync.store.get()).toMatchObject({ text: "mine, typed on", unsaved: true });
      sync.flushNow();
      expect(sent[1]).toMatchObject({ content: "mine, typed on", base: "B1", saved: "B1" });
    });

    it("sends no versions before a file has one (an older agent)", () => {
      const { sync, sent } = setup();
      sync.startSession("a.py");
      sync.replaceText("v1");
      sync.edit("x");
      sync.flushNow();
      expect(sent[0]).not.toHaveProperty("base");
      expect(sync.merges()).toBe(false);
    });
  });

  it("ignores edits with no file open", () => {
    const { sync, sent } = setup();
    sync.edit("x");
    vi.advanceTimersByTime(WRITE_DELAY_MS);
    expect(sent).toEqual([]);
  });
});

describe("go to line", () => {
  it("is asked for the open file and cleared by another file or once done", () => {
    const { sync } = setup();
    sync.goTo(3);
    expect(sync.store.get().goto).toBeNull();                 // nothing open
    sync.startSession("a.py");
    sync.goTo(3);
    expect(sync.store.get().goto).toBe(3);
    sync.wentTo();
    expect(sync.store.get().goto).toBeNull();
    sync.goTo(7);
    sync.startSession("b.py");
    expect(sync.store.get().goto).toBeNull();
  });
});
