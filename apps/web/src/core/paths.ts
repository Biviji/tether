/**
 * Project-relative path helpers. Pure functions; paths always use "/" (the agent
 * converts on Windows). Ported from mobile-web/src/shared/utils/paths.js.
 */

export const baseName = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

export function dirName(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

/** Tidy a typed path: trim, "\" -> "/", no doubled or leading slashes. */
export const normalizePath = (raw: string): string =>
  raw.trim().replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/^\/+/, "");

/** Returns an error message, or "" if the path can be used. */
export function validatePath(path: string): string {
  if (!path) return "Enter a file path.";
  if (path.endsWith("/")) return "Add a file name after the folder.";
  if (path.split("/").some((part) => part === "." || part === "..")) {
    return "Use a path inside the project, without . or .. parts.";
  }
  return "";
}

/** [start, end] of the file name without its extension: what a rename usually changes. */
export function nameStemRange(path: string): [number, number] {
  const name = baseName(path);
  const start = path.length - name.length;
  const dot = name.lastIndexOf(".");
  return [start, dot > 0 ? start + dot : path.length];
}

/**
 * Give the file name `ext` in place of its current extension. Returns the new path and the
 * caret position at the end of the name, so the next keystrokes go into the name:
 *   withExtension("leetcode/", "py")      -> ["leetcode/.py", 9]
 *   withExtension("src/main.js", "ts")    -> ["src/main.ts", 8]
 */
export function withExtension(path: string, ext: string): [string, number] {
  const name = baseName(path);
  const start = path.length - name.length;
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : dot === 0 ? "" : name;
  return [`${path.slice(0, start)}${stem}.${ext}`, start + stem.length];
}

/** The extension in lower case, without the dot ("" if none). ".env" counts as "env". */
export function extension(path: string): string {
  const name = baseName(path).toLowerCase();
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1);
}
