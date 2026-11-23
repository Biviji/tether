import { describe, expect, it, vi } from "vitest";
import { createStore } from "@/core/store/createStore";

describe("createStore", () => {
  it("merges updates and notifies subscribers", () => {
    const store = createStore({ count: 0, name: "a" });
    const listener = vi.fn();
    store.subscribe(listener);
    store.set({ count: 1 });
    store.set((s) => ({ count: s.count + 1 }));
    expect(store.get()).toEqual({ count: 2, name: "a" });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("stays quiet when nothing changed", () => {
    const store = createStore({ count: 0 });
    const listener = vi.fn();
    store.subscribe(listener);
    store.set({ count: 0 });
    expect(listener).not.toHaveBeenCalled();
  });

  it("stops notifying after unsubscribe", () => {
    const store = createStore({ count: 0 });
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    store.set({ count: 1 });
    expect(listener).not.toHaveBeenCalled();
  });
});
