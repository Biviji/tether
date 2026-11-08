/**
 * The searchable file list. Each row: [name + folder (opens the file)] [✎ rename] [🗑 delete].
 * Clicks are handled by the delegated [data-action] handler in app/main.js.
 */
import { searchFiles } from "../store.js";
import { $, el } from "../../../shared/utils/dom.js";
import { baseName, dirName } from "../../../shared/utils/paths.js";

const MAX_RENDERED = 300; // keep the list fast on big projects

export function renderFileList() {
  const query = $("file-filter").value;
  const matches = searchFiles(query, MAX_RENDERED);
  const list = $("file-list");

  if (!matches.length) {
    list.replaceChildren(el("li", "file-list__empty", query.trim() ? "No matches" : "No files"));
    return;
  }
  list.replaceChildren(...matches.map(fileItem));
}

function fileItem(path) {
  const name = baseName(path);

  const open = actionButton("file-list__open", "open", path);
  open.append(el("span", "file-list__name", name), el("span", "file-list__dir", dirName(path) || "/"));

  const rename = actionButton("btn--icon btn--ghost file-list__rename", "rename", path);
  rename.textContent = "✎";
  rename.setAttribute("aria-label", `Rename ${name}`);

  const remove = actionButton("btn--icon btn--ghost file-list__delete", "delete", path);
  remove.textContent = "🗑";
  remove.setAttribute("aria-label", `Delete ${name}`);

  const li = el("li", "file-list__item");
  li.append(open, rename, remove);
  return li;
}

function actionButton(className, action, path) {
  const button = el("button", className);
  button.type = "button";
  button.dataset.action = action;
  button.dataset.path = path;
  return button;
}
