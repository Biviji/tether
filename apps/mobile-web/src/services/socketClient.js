/**
 * WebSocket connection to the desktop agent, with automatic reconnect
 * (exponential backoff, capped at 8 s). Knows nothing about files or editing;
 * it only moves JSON messages and reports connection changes.
 * Message format: packages/protocol/PROTOCOL.md
 */

const MAX_BACKOFF_MS = 8000;
const BASE_BACKOFF_MS = 500;

export function createSocket(token, { onOpen, onClose, onConnecting, onMessage }) {
  let ws = null;
  let ready = false;
  let retry = 0;

  function connect() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    ws = new WebSocket(`${proto}//${location.host}/ws?t=${encodeURIComponent(token)}`);
    onConnecting();

    ws.onopen = () => {
      ready = true;
      retry = 0;
      onOpen();
    };

    ws.onclose = () => {
      ready = false;
      onClose();
      const wait = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** retry++);
      setTimeout(connect, wait);
    };

    ws.onmessage = (event) => {
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      onMessage(msg);
    };
  }

  connect();

  return {
    get ready() { return ready; },

    /** Returns false (and sends nothing) while offline. */
    send(message) {
      if (!ready) return false;
      ws.send(JSON.stringify(message));
      return true;
    },
  };
}
