import { createStore } from "@/core/store/createStore";
import { isCompatible, type HelloEvent } from "@/core/socket/protocol";

/**
 * Where the link to the PC stands. Pure state: the app's session feeds it socket and
 * API events; screens read it. No DOM, no network.
 *
 *   no-token      opened without the pairing link
 *   connecting    first attempt (or a reconnect before we ever got through)
 *   online        socket open
 *   offline       was or might be reachable, retrying (retryAt says when)
 *   unauthorized  the agent refused the link (it was rotated with --new-token)
 *   incompatible  the agent speaks a protocol major this phone doesn't
 */
export type ConnectionStatus = "no-token" | "connecting" | "online" | "offline" | "unauthorized" | "incompatible";

export interface ConnectionState {
  status: ConnectionStatus;
  /** ms since epoch of the next reconnect attempt, while offline. */
  retryAt: number | null;
  /** Has the socket ever opened in this page? Decides Connecting vs Offline. */
  everConnected: boolean;
  /** From the agent's hello. */
  agentVersion: string | null;
  protocol: string | null;
  root: string | null;
}

const initial: ConnectionState = {
  status: "connecting",
  retryAt: null,
  everConnected: false,
  agentVersion: null,
  protocol: null,
  root: null,
};

export function createConnectionStore() {
  const store = createStore<ConnectionState>(initial);
  /** States the socket can't talk us out of: only a new link (a reload) can. */
  const final = () => ["no-token", "unauthorized", "incompatible"].includes(store.get().status);

  return {
    store,
    noToken: () => store.set({ status: "no-token", retryAt: null }),
    connecting() {
      if (final()) return;
      const { everConnected } = store.get();
      store.set({ status: everConnected ? "offline" : "connecting" });
    },
    opened() {
      if (final()) return;
      store.set({ status: "online", retryAt: null, everConnected: true });
    },
    closed(retryAt: number) {
      if (final()) return;
      store.set({ status: store.get().everConnected ? "offline" : "connecting", retryAt });
    },
    hello(event: HelloEvent) {
      store.set({ agentVersion: event.agent, protocol: event.protocol, root: event.root });
      if (!isCompatible(event.protocol)) store.set({ status: "incompatible", retryAt: null });
    },
    unauthorized: () => store.set({ status: "unauthorized", retryAt: null }),
  };
}

export type ConnectionStore = ReturnType<typeof createConnectionStore>;

export const isOnline = (state: ConnectionState) => state.status === "online";
