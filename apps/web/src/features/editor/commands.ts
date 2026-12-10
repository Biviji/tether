/**
 * Editing commands for code, used by the on-screen keyboard and by hardware keys.
 *
 * Each one reads a CodeMirror EditorState and returns the transaction that does the edit
 * (or null when there is nothing to do), so they are plain functions, easy to test, and
 * every edit lands in CodeMirror's own undo history. `run(view, command)` applies one.
 * Only the main selection is used: the phone never makes several.
 */
import { Annotation, EditorSelection, EditorState, Transaction, type Extension, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

export const INDENT = "    ";
const PROSE_FILE = /\.(md|markdown|txt)$/i;     // files where curly quotes are allowed
const CURLY_QUOTES = /[“”‘’]/;
const OPENS_BLOCK = /[:{[(]\s*$/;               // a line ending that should indent the next one
const PAIRS: Record<string, string> = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'", "`": "`" };
const CLOSERS = new Set([")", "]", "}", '"', "'", "`"]);

export type Command = (state: EditorState) => TransactionSpec | null;

/** Marks a change that came from the PC: it is shown, never sent back or rewritten. */
export const fromPC = Annotation.define<boolean>();

/** Apply a command to the editor, keeping the caret in view. Returns whether it did anything. */
export function run(view: EditorView, command: Command): boolean {
  const spec = command(view.state);
  if (!spec) return false;
  view.dispatch({ scrollIntoView: true, userEvent: "input", ...spec });
  return true;
}

const main = (state: EditorState) => state.selection.main;

/** Replace [from, to) with text and put the caret at `caret` (default: after the text). */
function replace(from: number, to: number, text: string, caret = from + text.length): TransactionSpec {
  return { changes: { from, to, insert: text }, selection: EditorSelection.cursor(caret) };
}

export const insert = (text: string): Command => (state) => {
  const { from, to } = main(state);
  return replace(from, to, text);
};

/**
 * Type a character from the keyboard. Openers close themselves ("(" -> "()" with the
 * caret inside) unless a word follows; typing a closer that is already next just steps
 * over it. Quotes only pair at a word boundary, so it's and don't stay single.
 */
export const typeChar = (ch: string): Command => (state) => {
  const { from: start, to: end } = main(state);
  const doc = state.doc;
  const next = doc.sliceString(end, end + 1);
  const prev = doc.sliceString(Math.max(0, start - 1), start);
  if (start === end && CLOSERS.has(ch) && next === ch) return { selection: EditorSelection.cursor(start + 1) };
  const close = PAIRS[ch];
  const isQuote = ch === '"' || ch === "'" || ch === "`";
  const freeAfter = next === "" || /[\s)\]},;:]/.test(next);
  const freeBefore = !isQuote || prev === "" || /[\s([{=,:]/.test(prev);
  if (close && freeAfter && freeBefore) {
    const selected = doc.sliceString(start, end);
    return replace(start, end, ch + selected + close, start + 1 + selected.length);
  }
  return replace(start, end, ch);
};

/** Enter that keeps the indent, adds one after a colon or opener, and splits {|} over three lines. */
export const smartEnter: Command = (state) => {
  const { from: start, to: end } = main(state);
  const line = state.doc.lineAt(start);
  const before = state.doc.sliceString(line.from, start);
  const indent = /^[ \t]*/.exec(before)?.[0] ?? "";
  const prev = state.doc.sliceString(Math.max(0, start - 1), start);
  // Between a pair like {|} the closer goes to its own line under the opener.
  if (start === end && "([{".includes(prev) && prev !== "" && state.doc.sliceString(start, start + 1) === PAIRS[prev]) {
    const inner = "\n" + indent + INDENT;
    return replace(start, end, inner + "\n" + indent, start + inner.length);
  }
  return replace(start, end, "\n" + indent + (OPENS_BLOCK.test(before) ? INDENT : ""));
};

export type BackspaceKind = "selection" | "indent" | "pair" | "join" | "char" | "none";

/**
 * Backspace that knows about code: deletes a selection; inside blank indentation goes
 * back one indent level; at the start of a line joins it to the previous one; deletes an
 * empty pair "(|)" as a whole; otherwise one character. Also says what it did, for the hint.
 */
export function smartBackspaceOf(state: EditorState): { spec: TransactionSpec | null; kind: BackspaceKind } {
  const { from: start, to: end } = main(state);
  if (start !== end) return { spec: replace(start, end, ""), kind: "selection" };
  if (start === 0) return { spec: null, kind: "none" };
  const line = state.doc.lineAt(start);
  const before = state.doc.sliceString(line.from, start);
  if (before.length > 0 && /^ +$/.test(before)) {
    const back = before.length % INDENT.length || INDENT.length;
    return { spec: replace(start - back, start, ""), kind: "indent" };
  }
  const prev = state.doc.sliceString(start - 1, start);
  if (PAIRS[prev] && state.doc.sliceString(start, start + 1) === PAIRS[prev]) {
    return { spec: replace(start - 1, start + 1, ""), kind: "pair" };
  }
  if (start === line.from) return { spec: replace(start - 1, start, ""), kind: "join" };
  // Don't split an emoji or other surrogate pair.
  const width = /[\uDC00-\uDFFF]/.test(prev) && start >= 2 ? 2 : 1;
  return { spec: replace(start - width, start, ""), kind: "char" };
}

export const smartBackspace: Command = (state) => smartBackspaceOf(state).spec;

export const indent: Command = insert(INDENT);

/** Remove up to one indent level from the start of the caret's line, keeping the caret on its text. */
export const outdent: Command = (state) => {
  const caret = main(state).head;
  const line = state.doc.lineAt(caret);
  let n = 0;
  while (n < INDENT.length && line.text.charAt(n) === " ") n++;
  if (!n) return null;
  return replace(line.from, line.from + n, "", Math.max(line.from, caret - n));
};

/** Copy the current line below itself and move the caret to the copy. */
export const duplicateLine: Command = (state) => {
  const caret = main(state).head;
  const line = state.doc.lineAt(caret);
  return replace(line.to, line.to, "\n" + line.text, line.to + 1 + (caret - line.from));
};

/** Move the caret by characters (left/right) or lines (up/down), keeping the column. */
export const moveCaret = (direction: "left" | "right" | "up" | "down", by = 1): Command => (state) => {
  const sel = main(state);
  const doc = state.doc;
  if (!sel.empty && (direction === "left" || direction === "right")) {
    return { selection: EditorSelection.cursor(direction === "left" ? sel.from : sel.to) };   // collapse first
  }
  let pos = direction === "left" || direction === "up" ? sel.from : sel.to;
  for (let i = 0; i < by; i++) {
    if (direction === "left") pos = Math.max(0, pos - 1);
    else if (direction === "right") pos = Math.min(doc.length, pos + 1);
    else {
      const line = doc.lineAt(pos);
      const column = pos - line.from;
      if (direction === "up" ? line.number === 1 : line.number === doc.lines) {
        pos = direction === "up" ? 0 : doc.length;
        break;
      }
      const target = doc.line(line.number + (direction === "up" ? -1 : 1));
      pos = Math.min(target.from + column, target.to);
    }
  }
  return { selection: EditorSelection.cursor(pos) };
};

/** Put back the word that autocorrect replaced, if the corrected word is still there. */
export const restoreWord = (from: number, corrected: string, original: string): Command => (state) =>
  state.sliceDoc(from, from + corrected.length) === corrected
    ? { changes: { from, to: from + corrected.length, insert: original } }
    : null;

/** Replace the word typed before the caret, starting at `from`, with a picked completion. */
export const complete = (from: number, text: string): Command => (state) => replace(from, main(state).head, text);

/** iOS types curly quotes; code needs straight ones. Fixes them as they are typed, outside prose files. */
export function straightQuotes(path: string | null): Extension {
  if (PROSE_FILE.test(path ?? "")) return [];
  return EditorState.transactionFilter.of((tr) => {
    if (!tr.docChanged || tr.annotation(fromPC)) return tr;
    let curly = false;
    tr.changes.iterChanges((_a, _b, _c, _d, inserted) => {
      if (CURLY_QUOTES.test(inserted.toString())) curly = true;
    });
    if (!curly) return tr;
    const changes: Array<{ from: number; to: number; insert: string }> = [];
    tr.changes.iterChanges((from, to, _c, _d, inserted) => {
      changes.push({ from, to, insert: inserted.toString().replace(/[“”]/g, '"').replace(/[‘’]/g, "'") });
    });
    // Same lengths, so the selection the transaction set still fits.
    const userEvent = tr.annotation(Transaction.userEvent);
    return [{
      changes,
      selection: tr.selection,
      scrollIntoView: tr.scrollIntoView,
      annotations: userEvent ? Transaction.userEvent.of(userEvent) : [],
    }];
  });
}

/** 1-based line and column of the caret. */
export function caretPosition(state: EditorState): { line: number; column: number } {
  const head = main(state).head;
  const line = state.doc.lineAt(head);
  return { line: line.number, column: head - line.from + 1 };
}
