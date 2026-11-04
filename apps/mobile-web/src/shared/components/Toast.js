/** Short status message at the bottom of the screen. Markup: #toast in index.html. */
import { $ } from "../utils/dom.js";

const SHOW_MS = 1800;
const SHOW_ERROR_MS = 4000;
let hideTimer = null;

export function toast(message, isError = false) {
  const node = $("toast");
  node.textContent = message;
  node.className = "toast toast--visible" + (isError ? " toast--error" : "");
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => { node.className = "toast"; }, isError ? SHOW_ERROR_MS : SHOW_MS);
}
