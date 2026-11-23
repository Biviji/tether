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

/** The extension in lower case, without the dot ("" if none). ".env" counts as "env". */
export function extension(path: string): string {
  const name = baseName(path).toLowerCase();
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1);
}
