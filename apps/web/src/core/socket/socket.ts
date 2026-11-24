import { parseAgentEvent, type AgentEvent, type PhoneMessage } from "./protocol";

/**
 * The WebSocket to the desktop agent, with automatic reconnect (exponential backoff,
 * capped at 8 s). Knows nothing about files or editing: it only moves typed messages
 * and reports connection changes. Ported from mobile-web/src/services/socketClient.js.
 */

export const BASE_BACKOFF_MS = 500;
export const MAX_BACKOFF_MS = 8000;

export interface SocketHandlers {
  onConnecting(): void;
  onOpen(): void;
  /** `retryAt` is when the next attempt starts (ms since epoch). */
  onClose(retryAt: number): void;
  onMessage(event: AgentEvent): void;
}

export interface Socket {
  readonly ready: boolean;
  /** Returns false (and sends nothing) while offline. */
  send(message: PhoneMessage): boolean;
  /** Skip the remaining backoff and try again now. */
  reconnectNow(): void;
  /** Close for good; no more reconnects. */
  close(): void;
}

type WebSocketLike = Pick<WebSocket, "send" | "close"> & {
  onopen: ((ev: Event) => void) | null;
  onclose: ((ev: CloseEvent) => void) | null;
  onmessage: ((ev: MessageEvent) => void) | null;
};

export interface SocketOptions {
  url: string;
  handlers: SocketHandlers;
  /** For tests. */
  createWebSocket?: (url: string) => WebSocketLike;
  now?: () => number;
}

/** ws(s)://<this host>/ws?t=<token> */
export function socketUrl(token: string, location: Pick<Location, "protocol" | "host"> = window.location): string {
  const scheme = location.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${location.host}/ws?t=${encodeURIComponent(token)}`;
}

export function backoffMs(attempt: number): number {
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** attempt);
}

export function createSocket({ url, handlers, createWebSocket, now = Date.now }: SocketOptions): Socket {
  const open = createWebSocket ?? ((u: string) => new WebSocket(u) as WebSocketLike);
  let ws: WebSocketLike | null = null;
  let ready = false;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  function connect() {
    timer = null;
    if (closed) return;
    handlers.onConnecting();
    const socket = open(url);
    ws = socket;

    socket.onopen = () => {
      if (ws !== socket) return;
      ready = true;
      attempt = 0;
      handlers.onOpen();
    };
    socket.onclose = () => {
      if (ws !== socket) return;          // an old socket we already replaced
      ready = false;
      ws = null;
      if (closed) return;
      const wait = backoffMs(attempt++);
      timer = setTimeout(connect, wait);
      handlers.onClose(now() + wait);
    };
    socket.onmessage = (message) => {
      if (ws !== socket || typeof message.data !== "string") return;
      const event = parseAgentEvent(message.data);
      if (event) handlers.onMessage(event);
    };
  }

  connect();

  return {
    get ready() {
      return ready;
    },
    send(message) {
      if (!ready || !ws) return false;
      ws.send(JSON.stringify(message));
      return true;
    },
    reconnectNow() {
      if (ready || closed || !timer) return;
      clearTimeout(timer);
      connect();
    },
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      ready = false;
      ws?.close();
      ws = null;
    },
  };
}
