import { createStore } from "@/core/store/createStore";

/**
 * Whether to offer Add to Home Screen (board Install). Only in an iOS Safari tab: there is
 * no App Store app, and once installed the app runs from the home screen. "Not now" hides it
 * until the app is opened again; "Got it" for good, on this device.
 */

const STORAGE_KEY = "tether.install";

type KeyValue = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): KeyValue | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function dismissedFor(storage: KeyValue | null): boolean {
  try {
    return storage?.getItem(STORAGE_KEY) === "dismissed";
  } catch {
    return false;
  }
}

export function createInstallStore(inBrowserTab: boolean, storage: KeyValue | null = browserStorage()) {
  const store = createStore({ offer: inBrowserTab && !dismissedFor(storage) });
  return {
    store,
    later: () => store.set({ offer: false }),
    done() {
      store.set({ offer: false });
      try {
        storage?.setItem(STORAGE_KEY, "dismissed");
      } catch {
        // Full or blocked: it shows again next time, which is harmless.
      }
    },
  };
}

export type InstallStore = ReturnType<typeof createInstallStore>;
