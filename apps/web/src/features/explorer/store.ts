import { ApiError } from "@/core/api/client";
import { createStore } from "@/core/store/createStore";
import type { FileListing } from "./api";
import { ancestors } from "./tree";

/**
 * The project's files as the phone knows them, plus what the tree shows (open folders,
 * search text). No DOM. The app updates it after creates, renames and deletes the PC
 * confirmed, so the list stays right without reloading it.
 */
export interface ExplorerState {
  root: string | null;
  files: string[];
  /** Every folder the agent listed, empty ones too, plus folders made since. */
  folders: string[];
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  /** The agent refused the link while loading. */
  unauthorized: boolean;
  query: string;
  open: ReadonlySet<string>;
  /**
   * The folders that were open before Collapse all, so Expand all puts them back. Any other
   * change to the open folders forgets it.
   */
  undo: ReadonlySet<string> | null;
}

const sorted = (files: Iterable<string>) => [...new Set(files)].sort();

export function createExplorerStore(fetchListing: () => Promise<FileListing>) {
  const store = createStore<ExplorerState>({
    root: null,
    files: [],
    folders: [],
    status: "idle",
    error: null,
    unauthorized: false,
    query: "",
    open: new Set(),
    undo: null,
  });
  let loads = 0;

  return {
    store,

    async load(): Promise<void> {
      const id = ++loads;
      store.set({ status: "loading", error: null });
      try {
        const listing = await fetchListing();
        if (id !== loads) return;                       // a newer load finished or is running
        const first = store.get().root === null;
        const folders = sorted(listing.folders ?? []);
        store.set({ root: listing.root, files: sorted(listing.files), folders, status: "ready", unauthorized: false });
        if (first && listing.files.length < 40) {
          // A small project (a LeetCode folder): start with every folder open.
          store.set({ open: new Set([...listing.files.flatMap(ancestors), ...folders]) });
        }
      } catch (err) {
        if (id !== loads) return;
        const unauthorized = err instanceof ApiError && err.unauthorized;
        store.set({ status: "error", error: err instanceof Error ? err.message : String(err), unauthorized });
      }
    },

    hasFile: (path: string) => store.get().files.includes(path),

    hasFolder: (path: string) =>
      store.get().folders.includes(path) || store.get().files.some((file) => file.startsWith(`${path}/`)),

    /** A folder the PC just made: it shows, open, with the folders above it open too. */
    addFolder(path: string) {
      const chain = [...ancestors(path), path];
      store.set((s) => ({ folders: sorted([...s.folders, ...chain]), open: new Set([...s.open, ...chain]), undo: null }));
    },

    /** A file the phone just created, so it shows up without a refresh. */
    addFile(path: string) {
      if (store.get().files.includes(path)) return;
      store.set((s) => ({ files: sorted([...s.files, path]) }));
    },

    /** After a rename the PC confirmed. */
    replaceFile(from: string, to: string) {
      store.set((s) => ({ files: sorted([...s.files.filter((p) => p !== from), to]) }));
    },

    /** After a delete the PC confirmed. */
    removeFile(path: string) {
      store.set((s) => ({ files: s.files.filter((p) => p !== path) }));
    },

    setQuery: (query: string) => store.set({ query }),

    toggleFolder(path: string) {
      store.set((s) => {
        const open = new Set(s.open);
        if (open.has(path)) open.delete(path);
        else open.add(path);
        return { open, undo: null };
      });
    },

    collapseAll: () => store.set({ open: new Set(), undo: null }),

    /**
     * Collapse all, or (when nothing is open) unfold again: the folders open before the last
     * collapse, or every folder if there is nothing to go back to.
     */
    toggleCollapse() {
      const { open, undo, files, folders } = store.get();
      if (open.size > 0) store.set({ open: new Set(), undo: open });
      else if (undo) store.set({ open: undo, undo: null });
      else store.set({ open: new Set([...files.flatMap(ancestors), ...folders]), undo: null });
    },

    /** Show open file: no search in the way, and the folders above it open (others stay as they are). */
    locate(path: string) {
      store.set((s) => {
        const missing = ancestors(path).filter((dir) => !s.open.has(dir));
        return missing.length ? { query: "", open: new Set([...s.open, ...missing]), undo: null } : { query: "" };
      });
    },

    /** Open every folder above `path`, so the file is visible in the tree. */
    reveal(path: string) {
      const missing = ancestors(path).filter((dir) => !store.get().open.has(dir));
      if (missing.length) store.set((s) => ({ open: new Set([...s.open, ...missing]), undo: null }));
    },
  };
}

export type ExplorerStore = ReturnType<typeof createExplorerStore>;
