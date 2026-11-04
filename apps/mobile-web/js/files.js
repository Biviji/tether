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

/** One row: [name + folder (opens the file)] [✎ rename] */
function fileItem(path) {
  const name = baseName(path);

  const open = actionButton("file-list__open", "open", path);
  open.append(textSpan("file-list__name", name), textSpan("file-list__dir", dirName(path) || "/"));

  const rename = actionButton("btn--icon btn--ghost file-list__rename", "rename", path);
  rename.textContent = "✎";
  rename.setAttribute("aria-label", `Rename ${name}`);

  const li = document.createElement("li");
  li.className = "file-list__item";
  li.append(open, rename);
  return li;
}

function actionButton(className, action, path) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.dataset.action = action;
  button.dataset.path = path;
  return button;
}

function textSpan(className, text) {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

function emptyItem(text) {
  const li = document.createElement("li");
  li.className = "file-list__empty";
  li.textContent = text;
  return li;
}
