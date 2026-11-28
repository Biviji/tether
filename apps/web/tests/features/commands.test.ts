import { EditorSelection, EditorState, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { describe, expect, it } from "vitest";
import {
  INDENT, caretPosition, complete, duplicateLine, fromPC, indent, insert, moveCaret, outdent, run, smartBackspace,
  smartBackspaceOf, smartEnter, straightQuotes, typeChar, type Command,
} from "@/features/editor/commands";

/** An editor state with the text and the caret (or selection) at the given offsets. */
function state(text: string, start = text.length, end = start, path: string | null = "a.py") {
  return EditorState.create({ doc: text, selection: EditorSelection.single(start, end), extensions: straightQuotes(path) });
}
/** Run commands one after another, like key presses. */
function press(s: EditorState, ...commands: Command[]) {
  for (const command of commands) {
    const spec = command(s);
    if (spec) s = s.update(spec).state;
  }
  return s;
}
const caretAt = (s: EditorState) => {
  const doc = s.doc.toString();
  const head = s.selection.main.head;
  return `${doc.slice(0, head)}|${doc.slice(head)}`;
};

describe("keyboard commands", () => {
  it("closes brackets and quotes, and steps over a closer that's already there", () => {
    let s = press(state("x = "), typeChar("("));
    expect(caretAt(s)).toBe("x = (|)");
    s = press(s, typeChar('"'));
    expect(caretAt(s)).toBe('x = ("|")');
    s = press(s, typeChar('"'), typeChar(")"));
    expect(caretAt(s)).toBe('x = ("")|');
  });

  it("does not pair a quote inside a word or an opener before a word", () => {
    expect(caretAt(press(state("don"), typeChar("'")))).toBe("don'|");
    expect(caretAt(press(state("x", 0), typeChar("(")))).toBe("(|x");
  });

  it("wraps a selection in the pair", () => {
    expect(press(state("a + b", 0, 5), typeChar("(")).doc.toString()).toBe("(a + b)");
  });

  it("smart backspace: one indent level, pairs, line joins, characters", () => {
    const back = (s: EditorState) => {
      const { spec, kind } = smartBackspaceOf(s);
      return { kind, after: spec ? s.update(spec).state : s };
    };
    const indent = back(state("if x:\n        "));
    expect(indent.kind).toBe("indent");
    expect(caretAt(indent.after)).toBe("if x:\n    |");
    expect(back(state("      ")).after.doc.toString()).toBe("    ");
    const pair = back(state("f()", 2));
    expect(pair.kind).toBe("pair");
    expect(caretAt(pair.after)).toBe("f|");
    const join = back(state("a\nb", 2));
    expect(join.kind).toBe("join");
    expect(caretAt(join.after)).toBe("a|b");
    expect(back(state("x😀")).after.doc.toString()).toBe("x");
    expect(back(state("")).kind).toBe("none");
    expect(back(state("abc", 0, 2)).after.doc.toString()).toBe("c");
  });

  it("keeps the indent on Enter and adds one after a colon or brace", () => {
    expect(press(state("    x = 1"), smartEnter).doc.toString()).toBe("    x = 1\n    ");
    expect(press(state("def f():"), smartEnter).doc.toString()).toBe("def f():\n    ");
    expect(press(state("if (a) {"), smartEnter).doc.toString()).toBe("if (a) {\n    ");
  });

  it("Enter between braces puts the closer on its own line", () => {
    expect(caretAt(press(state("if (a) {}", 8), smartEnter))).toBe("if (a) {\n    |\n}");
  });

  it("outdents by up to one level and keeps the caret on its text", () => {
    const s = press(state("        pass"), outdent);
    expect(s.doc.toString()).toBe("    pass");
    expect(s.selection.main.head).toBe(8);
    expect(press(state("  x"), outdent).doc.toString()).toBe("x");
    expect(outdent(state("x"))).toBeNull();
  });

  it("duplicates the current line", () => {
    expect(caretAt(press(state("a = 1\nb = 2", 2), duplicateLine))).toBe("a = 1\na |= 1\nb = 2");
  });

  it("moves the caret by characters and lines, keeping the column", () => {
    let s = press(state("abcd\nxy\nlonger", 3), moveCaret("down"));
    expect(caretAt(s)).toBe("abcd\nxy|\nlonger");      // clamped to the short line
    s = press(s, moveCaret("down"));
    expect(caretAt(s)).toBe("abcd\nxy\nlo|nger");
    s = press(s, moveCaret("up", 2));
    expect(caretAt(s)).toBe("ab|cd\nxy\nlonger");
    expect(press(s, moveCaret("left", 5)).selection.main.head).toBe(0);
    expect(press(s, moveCaret("right", 100)).selection.main.head).toBe(s.doc.length);
  });

  it("collapses a selection before moving", () => {
    const s = press(state("abcdef", 1, 4), moveCaret("right"));
    expect([s.selection.main.from, s.selection.main.to]).toEqual([4, 4]);
  });

  it("completes only the part of the word before the caret", () => {
    expect(caretAt(press(state("retclass", 3), complete(0, "return ")))).toBe("return |class");
  });
});

describe("editing rules", () => {
  it("straightens iOS smart quotes in code but not in prose", () => {
    const typed = (s: EditorState, text: string) => s.update({ changes: { from: s.doc.length, insert: text } }).state.doc.toString();
    expect(typed(state("print("), "“hi” + ‘x’)")).toBe(`print("hi" + 'x')`);
    expect(typed(state("", 0, 0, "notes.md"), "“quote”")).toBe("“quote”");
  });

  it("leaves text from the PC exactly as it is", () => {
    const s = state("");
    const fromThePC = s.update({ changes: { from: 0, insert: "“as on disk”" }, annotations: [fromPC.of(true), Transaction.addToHistory.of(false)] });
    expect(fromThePC.state.doc.toString()).toBe("“as on disk”");
  });

  it("reports line and column", () => {
    expect(caretPosition(state("ab\ncde", 5))).toEqual({ line: 2, column: 3 });
    expect(caretPosition(state("", 0))).toEqual({ line: 1, column: 1 });
  });

  it("Tab inserts one indent level, replacing a selection", () => {
    expect(caretAt(press(state("x"), indent))).toBe(`x${INDENT}|`);
    expect(caretAt(press(state("a bad b", 2, 5), indent))).toBe(`a ${INDENT}| b`);
    expect(caretAt(press(state("ab", 1), insert("->")))).toBe("a->|b");
  });

  it("outdent does nothing on a line without indent", () => {
    expect(outdent(state("x = 1", 2))).toBeNull();
  });

  it("smart backspace as a command is the same as its plain form", () => {
    const s = state("    ");
    expect(smartBackspace(s)).toEqual(smartBackspaceOf(s).spec);
  });

  it("stops the caret at the start and end of the file", () => {
    expect(caretAt(press(state("ab", 0), moveCaret("left")))).toBe("|ab");
    expect(caretAt(press(state("ab"), moveCaret("right")))).toBe("ab|");
    expect(caretAt(press(state("ab\ncd", 1), moveCaret("up")))).toBe("|ab\ncd");
    expect(caretAt(press(state("ab\ncd", 4), moveCaret("down")))).toBe("ab\ncd|");
    expect(caretAt(press(state("abcdef", 1), moveCaret("right", 3)))).toBe("abcd|ef");
  });

  it("runs a command on a live editor and says whether it did anything", () => {
    const view = new EditorView({ state: state("x"), parent: document.body });
    expect(run(view, typeChar("("))).toBe(true);
    expect(view.state.doc.toString()).toBe("x()");
    expect(run(view, outdent)).toBe(false);                     // nothing to outdent
    expect(view.state.doc.toString()).toBe("x()");
    view.destroy();
  });
});
