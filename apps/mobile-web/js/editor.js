/**
 * The code textarea: smart Enter, Tab/outdent, the extra-keys bar, cursor
 * position and iOS smart-quote fixing. Reports edits through onEdit().
 */
import { $ } from "./ui.js";

const INDENT = "    ";
const PROSE_FILE = /\.(md|txt)$/i;      // files where curly quotes are allowed
const CURLY_QUOTES = /[“”‘’]/;
const OPENS_BLOCK = /[:{\[(]\s*$/;       // line ending that should indent the next one

const ta = () => $("editor");

/* ---------- Public API ---------- */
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

  // touchstart + preventDefault keeps the keyboard open and the focus in the textarea
  const keybar = $("keybar");
  keybar.addEventListener("touchstart", onKeybar, { passive: false });
  keybar.addEventListener("mousedown", onKeybar);
}

export const getText = () => ta().value;

export function clearText() {
  ta().value = "";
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

/* ---------- Editing helpers ---------- */
function insert(text) {
  const el = ta();
  el.focus();
  // execCommand keeps native undo working; fall back if it's unsupported
  if (!document.execCommand("insertText", false, text)) {
    el.setRangeText(text, el.selectionStart, el.selectionEnd, "end");
    el.dispatchEvent(new Event("input"));
  }
}

function lineStart() {
  const el = ta();
  return el.value.lastIndexOf("\n", el.selectionStart - 1) + 1;
}

function outdent() {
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
  let line = 1;
  for (let i = 0; i < before.length; i++) if (before.charCodeAt(i) === 10) line++;
  const col = el.selectionStart - before.lastIndexOf("\n");
  $("cursor-pos").textContent = `Ln ${line}, Col ${col}`;
}

/* ---------- Keybar ---------- */
function onKeybar(e) {
  const button = e.target.closest("[data-key]");
  if (!button) return;
  e.preventDefault();
  handleKey(button.dataset.key);
}

function handleKey(key) {
  if (key === "tab") insert(INDENT);
  else if (key === "outdent") outdent();
  else if (key === "undo") { ta().focus(); document.execCommand("undo"); }
  else insert(key);
}
