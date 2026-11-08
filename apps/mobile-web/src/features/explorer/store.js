/**
 * The project's file list as the phone knows it. No DOM here; components read
 * from it and the app updates it after creates, renames and deletes.
 */

let files = [];
let projectName = "Project";

export function setListing({ root, files: list }) {
  projectName = root;
  files = list;
}

export const getProjectName = () => projectName;
export const hasFile = (path) => files.includes(path);

/** Add a path the phone just created, so it shows up without a refresh. */
export function addFile(path) {
  if (files.includes(path)) return;
  files.push(path);
  files.sort();
}

/** Update the list after a rename confirmed by the PC. */
export function replaceFile(from, to) {
  files = files.filter((path) => path !== from);
  addFile(to);
}

/** Drop a path after a delete confirmed by the PC. */
export function removeFile(path) {
  files = files.filter((p) => p !== path);
}

/** Paths containing `query` (case-insensitive), at most `limit` of them. */
export function searchFiles(query, limit) {
  const needle = query.trim().toLowerCase();
  return files.filter((path) => !needle || path.toLowerCase().includes(needle)).slice(0, limit);
}
