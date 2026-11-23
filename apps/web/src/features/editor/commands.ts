/**
 * Editing commands for the code textarea: smart Enter, Tab and outdent, and iOS smart-quote
 * fixing. Ported from mobile-web's CodeEditor.js. They go through execCommand where it
 * exists so the browser's own undo keeps working, and fire "input" otherwise.
 * CodeMirror replaces all of this in step 1.4.
 */

export const INDENT = "    ";
const PROSE_FILE = /\.(md|txt)$/i;          // files where curly quotes are allowed
const CURLY_QUOTES = /[“”‘’]/;
const OPENS_BLOCK = /[:{[(]\s*$/;           // a line ending that should indent the next one

function lineStart(el: HTMLTextAreaElement): number {
  return el.value.lastIndexOf("\n", el.selectionStart - 1) + 1;
}

export function insert(el: HTMLTextAreaElement, text: string): void {
  el.focus();
  if (!document.execCommand?.("insertText", false, text)) {
    el.setRangeText(text, el.selectionStart, el.selectionEnd, "end");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

export function smartEnter(el: HTMLTextAreaElement): void {
  const line = el.value.slice(lineStart(el), el.selectionStart);
  const indent = /^[ \t]*/.exec(line)?.[0] ?? "";
  insert(el, "\n" + indent + (OPENS_BLOCK.test(line) ? INDENT : ""));
}

export function outdent(el: HTMLTextAreaElement): void {
  const start = lineStart(el);
  let n = 0;
  while (n < INDENT.length && el.value.charAt(start + n) === " ") n++;
  if (!n) return;
  const caret = el.selectionStart;
  el.focus();
  el.setSelectionRange(start, start + n);
  if (!document.execCommand?.("delete")) {
    el.setRangeText("", start, start + n, "start");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const pos = Math.max(start, caret - n);
  el.setSelectionRange(pos, pos);
}

export function undo(el: HTMLTextAreaElement): void {
  el.focus();
  document.execCommand?.("undo");
}

/** iOS types curly quotes; code needs straight ones (same length, so the caret stays put). */
export function straightenQuotes(el: HTMLTextAreaElement, path: string | null): void {
  if (PROSE_FILE.test(path ?? "") || !CURLY_QUOTES.test(el.value)) return;
  const { selectionStart, selectionEnd } = el;
  el.value = el.value.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
  el.setSelectionRange(selectionStart, selectionEnd);
}

/** 1-based line and column of the caret. */
export function caretPosition(text: string, offset: number): { line: number; column: number } {
  const before = text.slice(0, offset);
  return { line: before.split("\n").length, column: offset - before.lastIndexOf("\n") };
}
