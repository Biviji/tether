import { useSyncExternalStore } from "react";

/**
 * A minimal observable store: state lives outside React, screens subscribe with useStore().
 * Stores never touch the DOM (see the architecture rules); they hold state and call api.ts
 * or the socket client.
 */
export interface Store<S> {
  get(): S;
  set(next: Partial<S> | ((current: S) => Partial<S>)): void;
  subscribe(listener: () => void): () => void;
}

export function createStore<S extends object>(initial: S): Store<S> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(next) {
      const patch = typeof next === "function" ? next(state) : next;
      const changed = Object.keys(patch).some((key) => !Object.is(patch[key as keyof S], state[key as keyof S]));
      if (!changed) return;
      state = { ...state, ...patch };
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/**
 * Subscribe a component to a store, optionally to one slice of it.
 * The selector must return something stable (a field of the state, not a new object),
 * or React would see a change on every read.
 */
export function useStore<S extends object, T = S>(store: Store<S>, select: (state: S) => T = (s) => s as unknown as T): T {
  return useSyncExternalStore(
    store.subscribe,
    () => select(store.get()),
    () => select(store.get()),
  );
}
