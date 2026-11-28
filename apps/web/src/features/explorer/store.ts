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
        return { open };
      });
    },

    collapseAll: () => store.set({ open: new Set() }),

    /** Open every folder above `path`, so the file is visible in the tree. */
    reveal(path: string) {
      store.set((s) => ({ open: new Set([...s.open, ...ancestors(path)]) }));
    },
  };
}

export type ExplorerStore = ReturnType<typeof createExplorerStore>;
