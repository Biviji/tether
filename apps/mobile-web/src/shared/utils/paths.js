/**
 * Project-relative path helpers. Pure functions, no DOM: unit-tested in
 * tests/paths.test.js. Paths always use "/" (the agent converts on Windows).
 */

export const baseName = (path) => path.slice(path.lastIndexOf("/") + 1);

export function dirName(path) {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

/** Tidy a typed path: trim, "\" -> "/", no doubled or leading slashes. */
export const normalizePath = (raw) =>
  raw.trim().replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/^\/+/, "");

/** Returns an error message, or "" if the path can be used. */
export function validatePath(path) {
  if (!path) return "Enter a file path.";
  if (path.endsWith("/")) return "Add a file name after the folder.";
  if (path.split("/").some((part) => part === "." || part === "..")) {
    return "Use a path inside the project, without . or .. parts.";
  }
  return "";
}

/** [start, end] of the file name without its extension: what a rename usually changes. */
export function nameStemRange(path) {
  const name = baseName(path);
  const start = path.length - name.length;
  const dot = name.lastIndexOf(".");
  return [start, dot > 0 ? start + dot : path.length];
}
