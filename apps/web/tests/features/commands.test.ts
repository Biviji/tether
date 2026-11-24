import { afterEach, describe, expect, it } from "vitest";
import { duplicateLine, moveCaret, smartBackspace, smartEnter, typeChar } from "@/features/editor/commands";

// jsdom has no execCommand, so the commands take their setRangeText path here.
function area(value: string, start = value.length, end = start) {
  const el = document.createElement("textarea");
  document.body.append(el);
  el.value = value;
  el.setSelectionRange(start, end);
  return el;
}
const caretAt = (el: HTMLTextAreaElement) => `${el.value.slice(0, el.selectionStart)}|${el.value.slice(el.selectionStart)}`;

describe("keyboard commands", () => {
  afterEach(() => document.querySelectorAll("body > textarea").forEach((el) => el.remove()));

  it("closes brackets and quotes, and steps over a closer that's already there", () => {
    const el = area("x = ");
    typeChar(el, "(");
    expect(caretAt(el)).toBe("x = (|)");
    typeChar(el, '"');
    expect(caretAt(el)).toBe('x = ("|")');
    typeChar(el, '"');
    typeChar(el, ")");
    expect(caretAt(el)).toBe('x = ("")|');
  });

  it("does not pair a quote inside a word or an opener before a word", () => {
    const word = area("don");
    typeChar(word, "'");
    expect(caretAt(word)).toBe("don'|");
    const before = area("x", 0);
    typeChar(before, "(");
    expect(caretAt(before)).toBe("(|x");
  });

  it("wraps a selection in the pair", () => {
    const el = area("a + b", 0, 5);
    typeChar(el, "(");
    expect(el.value).toBe("(a + b)");
  });

  it("smart backspace: one indent level, pairs, line joins, characters", () => {
    const indent = area("if x:\n        ");
    expect(smartBackspace(indent)).toBe("indent");
    expect(caretAt(indent)).toBe("if x:\n    |");
    const odd = area("      ");
    smartBackspace(odd);
    expect(odd.value).toBe("    ");
    const pair = area("f()", 2);
    expect(smartBackspace(pair)).toBe("pair");
    expect(caretAt(pair)).toBe("f|");
    const join = area("a\nb", 2);
    expect(smartBackspace(join)).toBe("join");
    expect(caretAt(join)).toBe("a|b");
    const emoji = area("x😀");
    smartBackspace(emoji);
    expect(emoji.value).toBe("x");
    expect(smartBackspace(area(""))).toBe("none");
  });

  it("Enter between braces puts the closer on its own line", () => {
    const el = area("if (a) {}", 8);
    smartEnter(el);
    expect(caretAt(el)).toBe("if (a) {\n    |\n}");
  });

  it("duplicates the current line", () => {
    const el = area("a = 1\nb = 2", 2);
    duplicateLine(el);
    expect(caretAt(el)).toBe("a = 1\na |= 1\nb = 2");
  });

  it("moves the caret by characters and lines, keeping the column", () => {
    const el = area("abcd\nxy\nlonger", 3);
    moveCaret(el, "down");
    expect(caretAt(el)).toBe("abcd\nxy|\nlonger");      // clamped to the short line
    moveCaret(el, "down");
    expect(caretAt(el)).toBe("abcd\nxy\nlo|nger");
    moveCaret(el, "up", 2);
    expect(caretAt(el)).toBe("ab|cd\nxy\nlonger");
    moveCaret(el, "left", 5);
    expect(el.selectionStart).toBe(0);
    moveCaret(el, "right", 100);
    expect(el.selectionStart).toBe(el.value.length);
  });

  it("collapses a selection before moving", () => {
    const el = area("abcdef", 1, 4);
    moveCaret(el, "right");
    expect([el.selectionStart, el.selectionEnd]).toEqual([4, 4]);
  });
});
