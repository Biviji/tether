/**
 * The code textarea: smart Enter, Tab/outdent and iOS smart-quote fixing.
 * Reports edits through onEdit(). The editing commands (insert, outdent, undo)
 * are exported for the keybar.
 */
import { $ } from "../../../shared/utils/dom.js";
import { renderCursorPos } from "./StatusBar.js";

export const INDENT = "    ";
const PROSE_FILE = /\.(md|txt)$/i;      // files where curly quotes are allowed
const CURLY_QUOTES = /[“”‘’]/;
const OPENS_BLOCK = /[:{\[(]\s*$/;       // line ending that should indent the next one

const ta = () => $("editor");

/* ---------- Setup ---------- */
export function initEditor({ onEdit, getPath }) {
  const el = ta();

  el.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      smartEnter();
    } else if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) outdent(); else insert(INDENT);
    }
  });

  el.addEventListener("input", () => {
    if (!PROSE_FILE.test(getPath() || "")) straightenQuotes();
    onEdit();
    updateCursorPos();
  });

  el.addEventListener("click", updateCursorPos);
  el.addEventListener("keyup", updateCursorPos);
}

/* ---------- Content ---------- */
export const getText = () => ta().value;

export function clearText() {
  ta().value = "";
  updateCursorPos();
}

/** Replace the whole text but keep the cursor and scroll position. */
export function replaceText(text) {
  const el = ta();
  const { selectionStart: start, selectionEnd: end, scrollTop } = el;
  el.value = text;
  el.setSelectionRange(Math.min(start, text.length), Math.min(end, text.length));
  el.scrollTop = scrollTop;
  updateCursorPos();
}

/* ---------- Editing commands ---------- */
export function insert(text) {
  const el = ta();
  el.focus();
  // execCommand keeps native undo working; fall back if it's unsupported
  if (!document.execCommand("insertText", false, text)) {
    el.setRangeText(text, el.selectionStart, el.selectionEnd, "end");
    el.dispatchEvent(new Event("input"));
  }
}

export function outdent() {
  const el = ta();
  const start = lineStart();
  let n = 0;
  while (n < INDENT.length && el.value.charAt(start + n) === " ") n++;
  if (!n) return;

  const caret = el.selectionStart;
  el.focus();
  el.setSelectionRange(start, start + n);
  if (!document.execCommand("delete")) {
    el.setRangeText("", start, start + n, "start");
    el.dispatchEvent(new Event("input"));
  }
  const pos = Math.max(start, caret - n);
  el.setSelectionRange(pos, pos);
}

export function undo() {
  ta().focus();
  document.execCommand("undo");
}

/* ---------- Internals ---------- */
function lineStart() {
  const el = ta();
  return el.value.lastIndexOf("\n", el.selectionStart - 1) + 1;
}

function smartEnter() {
  const el = ta();
  const line = el.value.slice(lineStart(), el.selectionStart);
  const indent = (line.match(/^[ \t]*/) || [""])[0];
  insert("\n" + indent + (OPENS_BLOCK.test(line) ? INDENT : ""));
}

/** iOS types curly quotes; code needs straight ones (same length, so the caret stays put). */
function straightenQuotes() {
  const el = ta();
  if (!CURLY_QUOTES.test(el.value)) return;
  const { selectionStart: start, selectionEnd: end } = el;
  el.value = el.value.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
  el.setSelectionRange(start, end);
}

function updateCursorPos() {
  const el = ta();
  const before = el.value.slice(0, el.selectionStart);
  const line = before.split("\n").length;
  const column = el.selectionStart - before.lastIndexOf("\n");
  renderCursorPos(line, column);
}
