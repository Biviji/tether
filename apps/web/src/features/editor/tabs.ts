import { createStore } from "@/core/store/createStore";

/**
 * The open files (boards: Main's tab strip, Tabs). Only one file is live at a time, the
 * one in the sync store; the others are just names, plus the text they had when they were
 * left, for the previews. Switching opens the file again, so it always shows what the PC has.
 *
 * The list is kept on the device, so the tabs are still there when the app is reopened.
 * No DOM.
 */

export const MAX_TABS = 20;
const STORAGE_KEY = "tether.tabs";

export interface TabsState {
  /** Opening order; a new tab goes after the current one, like in a browser. */
  paths: string[];
  /** Last known text per path, for previews. Kept in memory only. */
  previews: Readonly<Record<string, string>>;
}

type KeyValue = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): KeyValue | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function load(storage: KeyValue | null): string[] {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((p): p is string => typeof p === "string").slice(0, MAX_TABS) : [];
  } catch {
    return [];
  }
}

export function createTabsStore(storage: KeyValue | null = browserStorage()) {
  const store = createStore<TabsState>({ paths: load(storage), previews: {} });

  const save = (paths: string[]) => {
    store.set({ paths });
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(paths));
    } catch {
      // Full or blocked: the tabs still work until the app is closed.
    }
  };
  const withoutPreview = (path: string) =>
    Object.fromEntries(Object.entries(store.get().previews).filter(([p]) => p !== path));

  return {
    store,

    /** Show `path` as a tab, after `current` if it's new. */
    open(path: string, current: string | null) {
      const { paths } = store.get();
      if (paths.includes(path)) return;
      const after = current ? paths.indexOf(current) : -1;
      const at = after < 0 ? paths.length : after + 1;
      const next = [...paths.slice(0, at), path, ...paths.slice(at)];
      // Too many: drop the oldest tab that isn't the one being left or opened.
      const extra = next.findIndex((p) => p !== path && p !== current);
      save(next.length > MAX_TABS && extra >= 0 ? next.filter((_, i) => i !== extra) : next);
    },

    /** Removes the tab; returns the tab to show instead (its neighbour), or null if none is left. */
    close(path: string): string | null {
      const { paths } = store.get();
      const at = paths.indexOf(path);
      if (at < 0) return null;
      const next = paths.filter((p) => p !== path);
      store.set({ previews: withoutPreview(path) });
      save(next);
      return next[Math.min(at, next.length - 1)] ?? null;
    },

    rename(from: string, to: string) {
      const { paths, previews } = store.get();
      if (!paths.includes(from)) return;
      const { [from]: text, ...rest } = previews;
      store.set({ previews: text === undefined ? rest : { ...rest, [to]: text } });
      save(paths.map((p) => (p === from ? to : p)).filter((p, i, all) => all.indexOf(p) === i));
    },

    /** Forget tabs of files that are gone (deleted, or another project). */
    keepOnly(files: readonly string[]) {
      const known = new Set(files);
      const { paths } = store.get();
      if (paths.every((p) => known.has(p))) return;
      store.set({ previews: Object.fromEntries(Object.entries(store.get().previews).filter(([p]) => known.has(p))) });
      save(paths.filter((p) => known.has(p)));
    },

    remember(path: string, text: string) {
      if (store.get().paths.includes(path)) store.set({ previews: { ...store.get().previews, [path]: text } });
    },
  };
}

export type TabsStore = ReturnType<typeof createTabsStore>;
