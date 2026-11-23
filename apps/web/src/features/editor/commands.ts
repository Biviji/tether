/**
 * Editing commands for the code textarea, used by the on-screen keyboard and hardware keys.
 * Every change goes through replaceRange(), which uses execCommand where the browser has
 * it, so the browser's own undo and redo keep working; otherwise (jsdom) it edits the
 * value and fires "input". CodeMirror replaces this in step 1.4.
 */

export const INDENT = "    ";
const PROSE_FILE = /\.(md|txt)$/i;          // files where curly quotes are allowed
const CURLY_QUOTES = /[“”‘’]/;
const OPENS_BLOCK = /[:{[(]\s*$/;           // a line ending that should indent the next one
const PAIRS: Record<string, string> = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'", "`": "`" };
const CLOSERS = new Set([")", "]", "}", '"', "'", "`"]);

type Area = HTMLTextAreaElement;

const lineStartOf = (text: string, offset: number) => text.lastIndexOf("\n", offset - 1) + 1;
function lineEndOf(text: string, offset: number) {
  const end = text.indexOf("\n", offset);
  return end < 0 ? text.length : end;
}

/** Replace [start, end) with text and put the caret at `caret` (default: after the text). */
export function replaceRange(el: Area, start: number, end: number, text: string, caret = start + text.length): void {
  el.focus();
  el.setSelectionRange(start, end);
  const ok = text
    ? document.execCommand?.("insertText", false, text)
    : start === end || document.execCommand?.("delete");
  if (!ok) {
    el.setRangeText(text, start, end, "end");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  el.setSelectionRange(caret, caret);
}

export function insert(el: Area, text: string): void {
  replaceRange(el, el.selectionStart, el.selectionEnd, text);
}

/**
 * Type a character from the keyboard. Openers close themselves ("(" -> "()" with the
 * caret inside) unless a word follows; typing a closer that is already next just steps
 * over it. Quotes only pair at a word boundary, so it's and don't stay single.
 */
export function typeChar(el: Area, ch: string): void {
  const { value, selectionStart: start, selectionEnd: end } = el;
  const next = value.charAt(end);
  const prev = value.charAt(start - 1);
  if (start === end && CLOSERS.has(ch) && next === ch) {
    el.setSelectionRange(start + 1, start + 1);
    return;
  }
  const close = PAIRS[ch];
  const isQuote = ch === '"' || ch === "'" || ch === "`";
  const freeAfter = next === "" || /[\s)\]},;:]/.test(next);
  const freeBefore = !isQuote || prev === "" || /[\s([{=,:]/.test(prev);
  if (close && freeAfter && freeBefore) {
    const selected = value.slice(start, end);
    replaceRange(el, start, end, ch + selected + close, start + 1 + selected.length);
    return;
  }
  insert(el, ch);
}

export function smartEnter(el: Area): void {
  const { value, selectionStart: start, selectionEnd: end } = el;
  const line = value.slice(lineStartOf(value, start), start);
  const indent = /^[ \t]*/.exec(line)?.[0] ?? "";
  const opens = OPENS_BLOCK.test(line);
  const prev = value.charAt(start - 1);
  // Between a pair like {|} the closer goes to its own line under the opener.
  if (start === end && "([{".includes(prev) && prev !== "" && value.charAt(start) === PAIRS[prev]) {
    const inner = "\n" + indent + INDENT;
    replaceRange(el, start, end, inner + "\n" + indent, start + inner.length);
    return;
  }
  insert(el, "\n" + indent + (opens ? INDENT : ""));
}

/**
 * Backspace that knows about code: deletes a selection; inside blank indentation goes
 * back one indent level; at the start of a line joins it to the previous one; deletes an
 * empty pair "(|)" as a whole; otherwise one character. Returns what it did, for the hint.
 */
export function smartBackspace(el: Area): "selection" | "indent" | "pair" | "join" | "char" | "none" {
  const { value, selectionStart: start, selectionEnd: end } = el;
  if (start !== end) {
    replaceRange(el, start, end, "");
    return "selection";
  }
  if (start === 0) return "none";
  const lineStart = lineStartOf(value, start);
  const before = value.slice(lineStart, start);
  if (before.length > 0 && /^ +$/.test(before)) {
    const back = before.length % INDENT.length || INDENT.length;
    replaceRange(el, start - back, start, "");
    return "indent";
  }
  const prev = value.charAt(start - 1);
  if (PAIRS[prev] && value.charAt(start) === PAIRS[prev]) {
    replaceRange(el, start - 1, start + 1, "");
    return "pair";
  }
  if (start === lineStart) {
    replaceRange(el, start - 1, start, "");
    return "join";
  }
  // Don't split an emoji or other surrogate pair.
  const width = /[\uDC00-\uDFFF]/.test(prev) && start >= 2 ? 2 : 1;
  replaceRange(el, start - width, start, "");
  return "char";
}

export function indent(el: Area): void {
  insert(el, INDENT);
}

export function outdent(el: Area): void {
  const { value, selectionStart: caret } = el;
  const start = lineStartOf(value, caret);
  let n = 0;
  while (n < INDENT.length && value.charAt(start + n) === " ") n++;
  if (!n) return;
  replaceRange(el, start, start + n, "", Math.max(start, caret - n));
}

/** Copy the current line below itself and move the caret to the copy. */
export function duplicateLine(el: Area): void {
  const { value, selectionStart: caret } = el;
  const start = lineStartOf(value, caret);
  const end = lineEndOf(value, caret);
  const line = value.slice(start, end);
  replaceRange(el, end, end, "\n" + line, end + 1 + (caret - start));
}

/** Move the caret by characters (left/right) or lines (up/down), keeping the column. */
export function moveCaret(el: Area, direction: "left" | "right" | "up" | "down", by = 1): void {
  const { value } = el;
  let pos = el.selectionStart === el.selectionEnd || direction === "left" || direction === "up" ? el.selectionStart : el.selectionEnd;
  if (el.selectionStart !== el.selectionEnd && (direction === "left" || direction === "right")) {
    el.setSelectionRange(pos, pos);                     // first press just collapses the selection
    return;
  }
  for (let i = 0; i < by; i++) {
    if (direction === "left") pos = Math.max(0, pos - 1);
    else if (direction === "right") pos = Math.min(value.length, pos + 1);
    else {
      const start = lineStartOf(value, pos);
      const column = pos - start;
      if (direction === "up") {
        if (start === 0) {
          pos = 0;
          break;
        }
        const prevStart = lineStartOf(value, start - 1);
        pos = Math.min(prevStart + column, start - 1);
      } else {
        const end = lineEndOf(value, pos);
        if (end === value.length) {
          pos = value.length;
          break;
        }
        pos = Math.min(end + 1 + column, lineEndOf(value, end + 1));
      }
    }
  }
  el.focus();
  el.setSelectionRange(pos, pos);
  keepCaretVisible(el);
}

/** Scroll the textarea so the caret's line is in view (setSelectionRange alone doesn't on iOS). */
export function keepCaretVisible(el: Area): void {
  const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight) || 20;
  const line = el.value.slice(0, el.selectionStart).split("\n").length - 1;
  const top = line * lineHeight;
  if (top < el.scrollTop) el.scrollTop = top;
  else if (top + lineHeight * 2 > el.scrollTop + el.clientHeight) el.scrollTop = top + lineHeight * 2 - el.clientHeight;
}

export function undo(el: Area): void {
  el.focus();
  document.execCommand?.("undo");
}

export function redo(el: Area): void {
  el.focus();
  document.execCommand?.("redo");
}

/** iOS types curly quotes; code needs straight ones (same length, so the caret stays put). */
export function straightenQuotes(el: Area, path: string | null): void {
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
