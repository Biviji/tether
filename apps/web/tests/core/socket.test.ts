import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isCompatible, parseAgentEvent } from "@/core/socket/protocol";
import { backoffMs, createSocket, socketUrl, type SocketHandlers } from "@/core/socket/socket";

class FakeWebSocket {
  static all: FakeWebSocket[] = [];
  sent: string[] = [];
  closed = false;
  onopen: ((ev: Event) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  constructor(readonly url: string) {
    FakeWebSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
  // test helpers
  open() {
    this.onopen?.(new Event("open"));
  }
  drop() {
    this.onclose?.(new CloseEvent("close"));
  }
  receive(data: unknown) {
    this.onmessage?.(new MessageEvent("message", { data: typeof data === "string" ? data : JSON.stringify(data) }));
  }
}

const latest = () => FakeWebSocket.all[FakeWebSocket.all.length - 1];

function handlers() {
  return {
    onConnecting: vi.fn<SocketHandlers["onConnecting"]>(),
    onOpen: vi.fn<SocketHandlers["onOpen"]>(),
    onClose: vi.fn<SocketHandlers["onClose"]>(),
    onMessage: vi.fn<SocketHandlers["onMessage"]>(),
  };
}

function start(h = handlers()) {
  const socket = createSocket({
    url: "ws://pc/ws?t=x",
    handlers: h,
    createWebSocket: (url) => new FakeWebSocket(url),
    now: () => 1000,
  });
  return { socket, h };
}

describe("socket client", () => {
  beforeEach(() => {
    FakeWebSocket.all = [];
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("builds the socket URL from the page's host and protocol", () => {
    expect(socketUrl("a b", { protocol: "http:", host: "192.168.0.3:8765" })).toBe("ws://192.168.0.3:8765/ws?t=a%20b");
    expect(socketUrl("x", { protocol: "https:", host: "pc.tail.ts.net" })).toBe("wss://pc.tail.ts.net/ws?t=x");
  });

  it("connects, reports open and sends JSON", () => {
    const { socket, h } = start();
    expect(h.onConnecting).toHaveBeenCalledOnce();
    expect(socket.send({ type: "ping" })).toBe(false);          // not open yet: nothing sent
    latest().open();
    expect(h.onOpen).toHaveBeenCalledOnce();
    expect(socket.ready).toBe(true);
    expect(socket.send({ type: "open", path: "a.py" })).toBe(true);
    expect(latest().sent).toEqual(['{"type":"open","path":"a.py"}']);
  });

  it("passes on known events and ignores garbage and unknown types", () => {
    const { h } = start();
    latest().open();
    latest().receive({ type: "ack", path: "a.py", seq: 3 });
    latest().receive("not json");
    latest().receive({ type: "from-the-future" });
    expect(h.onMessage).toHaveBeenCalledTimes(1);
    expect(h.onMessage).toHaveBeenCalledWith({ type: "ack", path: "a.py", seq: 3 });
  });

  it("reconnects with exponential backoff capped at 8 s, and resets after a success", () => {
    expect([0, 1, 2, 3, 4, 5].map(backoffMs)).toEqual([500, 1000, 2000, 4000, 8000, 8000]);
    const { h } = start();
    latest().drop();
    expect(h.onClose).toHaveBeenLastCalledWith(1500);
    vi.advanceTimersByTime(499);
    expect(FakeWebSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeWebSocket.all).toHaveLength(2);

    latest().drop();
    expect(h.onClose).toHaveBeenLastCalledWith(2000);             // 1 s the second time
    vi.advanceTimersByTime(1000);
    latest().open();
    latest().drop();
    expect(h.onClose).toHaveBeenLastCalledWith(1500);             // back to 500 ms
  });

  it("can skip the wait and retry now", () => {
    const { socket } = start();
    latest().drop();
    socket.reconnectNow();
    expect(FakeWebSocket.all).toHaveLength(2);
    vi.advanceTimersByTime(10_000);
    expect(FakeWebSocket.all).toHaveLength(2);                    // the old timer was cancelled
  });

  it("ignores events from a socket it already replaced", () => {
    const { h } = start();
    const first = latest();
    first.drop();
    vi.advanceTimersByTime(500);
    first.receive({ type: "pong" });
    first.open();
    expect(h.onMessage).not.toHaveBeenCalled();
    expect(h.onOpen).not.toHaveBeenCalled();
  });

  it("stops for good when closed", () => {
    const { socket } = start();
    latest().open();
    socket.close();
    expect(latest().closed).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(FakeWebSocket.all).toHaveLength(1);
    expect(socket.send({ type: "ping" })).toBe(false);
  });
});

describe("protocol", () => {
  it("parses only known agent events", () => {
    expect(parseAgentEvent('{"type":"hello","protocol":"0.2","agent":"0.1.0","root":"tether"}')?.type).toBe("hello");
    expect(parseAgentEvent("[1,2]")).toBeNull();
    expect(parseAgentEvent("null")).toBeNull();
  });

  it("accepts any minor version of the same major", () => {
    expect(isCompatible("0.2")).toBe(true);
    expect(isCompatible("0.9")).toBe(true);
    expect(isCompatible("1.0")).toBe(false);
    expect(isCompatible("garbage")).toBe(false);
  });
});
