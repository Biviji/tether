import { baseName, dirName } from "@/core/paths";

/** A file whose name or path contains the query, with where it was found (for highlighting). */
export interface FileMatch {
  path: string;
  name: string;
  /** The folder, "" at the project root. */
  dir: string;
  /** "name": [start, end) is in `name`. "path": the name didn't match; [start, end) is in `path`. */
  in: "name" | "path";
  start: number;
  end: number;
}

export const MAX_FILE_MATCHES = 300;     // keep the list fast on big projects

/**
 * File name search, case-insensitive: name hits first (those starting with the query before
 * the rest), then hits elsewhere in the path. Each group keeps the order of `files`.
 */
export function matchFiles(files: readonly string[], query: string, limit = MAX_FILE_MATCHES): FileMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const starts: FileMatch[] = [];
  const inName: FileMatch[] = [];
  const inPath: FileMatch[] = [];
  for (const path of files) {
    const name = baseName(path);
    const dir = dirName(path);
    const at = name.toLowerCase().indexOf(needle);
    if (at >= 0) {
      (at === 0 ? starts : inName).push({ path, name, dir, in: "name", start: at, end: at + needle.length });
      continue;
    }
    const inFull = path.toLowerCase().indexOf(needle);
    if (inFull >= 0) inPath.push({ path, name, dir, in: "path", start: inFull, end: inFull + needle.length });
  }
  return [...starts, ...inName, ...inPath].slice(0, limit);
}
