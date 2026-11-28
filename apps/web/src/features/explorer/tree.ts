import { baseName, dirName } from "@/core/paths";

/**
 * Turns the flat file list from the agent into the rows the Files tree shows.
 * Pure functions: the store keeps which folders are open, this decides what's visible.
 */

export type TreeRow =
  | { kind: "dir"; path: string; name: string; depth: number; open: boolean }
  | { kind: "file"; path: string; name: string; depth: number; dir?: string };

interface Dir {
  dirs: Map<string, Dir>;
  files: string[];
}

export const MAX_SEARCH_RESULTS = 300;     // keep the list fast on big projects

function buildTree(files: readonly string[]): Dir {
  const root: Dir = { dirs: new Map(), files: [] };
  for (const path of files) {
    const parts = path.split("/");
    let node = root;
    for (const part of parts.slice(0, -1)) {
      let next = node.dirs.get(part);
      if (!next) {
        next = { dirs: new Map(), files: [] };
        node.dirs.set(part, next);
      }
      node = next;
    }
    node.files.push(path);
  }
  return root;
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });

/** Folders first, then files, each sorted by name; only inside open folders. */
export function visibleRows(files: readonly string[], open: ReadonlySet<string>): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (node: Dir, prefix: string, depth: number) => {
    for (const name of [...node.dirs.keys()].sort(byName)) {
      const path = prefix ? `${prefix}/${name}` : name;
      const isOpen = open.has(path);
      rows.push({ kind: "dir", path, name, depth, open: isOpen });
      if (isOpen) walk(node.dirs.get(name)!, path, depth + 1);
    }
    for (const path of [...node.files].sort((a, b) => byName(baseName(a), baseName(b)))) {
      rows.push({ kind: "file", path, name: baseName(path), depth });
    }
  };
  walk(buildTree(files), "", 0);
  return rows;
}

/** Search: matching files as a flat list with their folder, best matches (name hits) first. */
export function searchRows(files: readonly string[], query: string, limit = MAX_SEARCH_RESULTS): TreeRow[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const inName: string[] = [];
  const inPath: string[] = [];
  for (const path of files) {
    if (baseName(path).toLowerCase().includes(needle)) inName.push(path);
    else if (path.toLowerCase().includes(needle)) inPath.push(path);
  }
  return [...inName, ...inPath].slice(0, limit).map((path) => ({
    kind: "file" as const,
    path,
    name: baseName(path),
    depth: 0,
    dir: dirName(path) || "/",
  }));
}

/** What the tree shows: search results while there is a query, otherwise the open folders. */
export function treeRows(files: readonly string[], open: ReadonlySet<string>, query: string): TreeRow[] {
  return query.trim() ? searchRows(files, query) : visibleRows(files, open);
}

/** Every folder that contains `path`, outermost first: open these to reveal it. */
export function ancestors(path: string): string[] {
  const parts = path.split("/").slice(0, -1);
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}
