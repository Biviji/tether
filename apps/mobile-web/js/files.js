/**
 * The file list view: loading, search filter and rendering.
 */
import { fetchFiles } from "./api.js";
import { $, baseName, dirName, toast } from "./ui.js";

const MAX_RENDERED = 300; // keep the list fast on big projects

let files = [];

export async function loadFiles(token) {
  try {
    const { root, files: list } = await fetchFiles(token);
    files = list;
    $("project-name").textContent = root;
    renderFileList();
  } catch (err) {
    toast(`Can't reach your PC: ${err.message}`, true);
  }
}

/** Add a path the phone just created, so it shows up without a refresh. */
export function addFile(path) {
  if (files.includes(path)) return;
  files.push(path);
  files.sort();
}

export function renderFileList() {
  const query = $("file-filter").value.trim().toLowerCase();
  const matches = files
    .filter((path) => !query || path.toLowerCase().includes(query))
    .slice(0, MAX_RENDERED);

  const list = $("file-list");
  if (!matches.length) {
    list.replaceChildren(emptyItem(query ? "No matches" : "No files"));
    return;
  }
  list.replaceChildren(...matches.map(fileItem));
}

function fileItem(path) {
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "file-list__item";
  button.dataset.action = "open";
  button.dataset.path = path;

  const dir = document.createElement("span");
  dir.className = "file-list__dir";
  dir.textContent = dirName(path) || "/";

  button.append(baseName(path), dir);
  li.append(button);
  return li;
}

function emptyItem(text) {
  const li = document.createElement("li");
  li.className = "file-list__empty";
  li.textContent = text;
  return li;
}
