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
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  /** The agent refused the link while loading. */
  unauthorized: boolean;
  query: string;
  open: ReadonlySet<string>;
  /**
   * The folders that were open before the last tree button (focus on a file, collapse all),
   * so tapping it again puts them back. Opening or closing a folder by hand forgets it.
   */
  undo: { kind: "focus"; path: string; open: ReadonlySet<string> } | { kind: "collapse"; open: ReadonlySet<string> } | null;
}

const sorted = (files: Iterable<string>) => [...new Set(files)].sort();

export function createExplorerStore(fetchListing: () => Promise<FileListing>) {
  const store = createStore<ExplorerState>({
    root: null,
    files: [],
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
        store.set({ root: listing.root, files: sorted(listing.files), status: "ready", unauthorized: false });
        if (first && listing.files.length < 40) {
          // A small project (a LeetCode folder): start with every folder open.
          store.set({ open: new Set(listing.files.flatMap(ancestors)) });
        }
      } catch (err) {
        if (id !== loads) return;
        const unauthorized = err instanceof ApiError && err.unauthorized;
        store.set({ status: "error", error: err instanceof Error ? err.message : String(err), unauthorized });
      }
    },

    hasFile: (path: string) => store.get().files.includes(path),

    /** Folders only exist through the files in them (the listing has no empty folders). */
    hasFolder: (path: string) => store.get().files.some((file) => file.startsWith(`${path}/`)),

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
      const { open, undo, files } = store.get();
      if (open.size > 0) store.set({ open: new Set(), undo: { kind: "collapse", open } });
      else if (undo?.kind === "collapse") store.set({ open: undo.open, undo: null });
      else store.set({ open: new Set(files.flatMap(ancestors)), undo: null });
    },

    /**
     * Show only the way to `path`: no search, every other folder folded. Tapping it again for
     * the same file puts the folders back. Returns true when it focused (the screen then
     * scrolls to the row), false when it put them back.
     */
    focusFile(path: string): boolean {
      const { open, undo } = store.get();
      if (undo?.kind === "focus" && undo.path === path) {
        store.set({ open: undo.open, undo: null });
        return false;
      }
      store.set({ query: "", open: new Set(ancestors(path)), undo: { kind: "focus", path, open } });
      return true;
    },

    /** Open every folder above `path`, so the file is visible in the tree. */
    reveal(path: string) {
      const missing = ancestors(path).filter((dir) => !store.get().open.has(dir));
      if (missing.length) store.set((s) => ({ open: new Set([...s.open, ...missing]), undo: null }));
    },
  };
}

export type ExplorerStore = ReturnType<typeof createExplorerStore>;
