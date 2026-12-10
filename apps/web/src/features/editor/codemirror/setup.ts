/**
 * CodeMirror 6 for the phone (board: Main). Everything here is styling and wiring; the
 * editing rules live in ../commands.ts and are shared with the on-screen keyboard.
 *
 * - The look comes from tokens.css: the theme only refers to CSS variables.
 * - The phone's own keyboard stays hidden (inputmode="none"); Tether's keyboard types.
 *   A hardware keyboard still works, with the same smart Enter, Tab and backspace.
 */
import { closeBrackets } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { go } from "@codemirror/lang-go";
import { bracketMatching, HighlightStyle, syntaxHighlighting, type LanguageSupport } from "@codemirror/language";
import { EditorState, type Extension } from "@codemirror/state";
import {
  drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers,
} from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { indent, outdent, run, smartBackspace, smartEnter, straightQuotes, type Command } from "../commands";
import { conflictMarkers } from "./conflicts";
import { correctedMark } from "./corrected";

/** The language for a file, from its extension; null for plain text. */
export function languageFor(path: string | null): LanguageSupport | null {
  const ext = /\.([a-z0-9]+)$/i.exec(path ?? "")?.[1]?.toLowerCase();
  switch (ext) {
    case "py":
    case "pyw":
      return python();
    case "js":
    case "mjs":
    case "cjs":
      return javascript();
    case "jsx":
      return javascript({ jsx: true });
    case "ts":
    case "mts":
    case "cts":
      return javascript({ typescript: true });
    case "tsx":
      return javascript({ typescript: true, jsx: true });
    case "java":
      return java();
    case "go":
      return go();
    case "c":
    case "h":
    case "cpp":
    case "cc":
    case "cxx":
    case "hpp":
    case "hh":
    case "hxx":
      return cpp();
    case "json":
      return json();
    case "md":
    case "markdown":
      return markdown();
    default:
      return null;
  }
}

/** Board colours: .kw .st .fn .dc, plus numbers and comments. */
const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.moduleKeyword, t.self], color: "var(--color-syntax-keyword)" },
  { tag: [t.string, t.special(t.string), t.regexp], color: "var(--color-syntax-string)" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.definition(t.function(t.variableName)), t.className, t.typeName], color: "var(--color-syntax-function)" },
  { tag: [t.meta, t.annotation, t.attributeName], color: "var(--color-syntax-decorator)" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "var(--color-syntax-purple)" },
  { tag: [t.comment, t.lineComment, t.blockComment], color: "var(--color-muted-2)", fontStyle: "italic" },
  { tag: t.heading, color: "var(--color-syntax-keyword)", fontWeight: "var(--weight-bold)" },
  { tag: t.link, color: "var(--color-syntax-function)" },
  { tag: t.invalid, color: "var(--color-danger-2)" },
]);

/** Board: the code area on Main (gutter 38px on the sunken colour, current line on the card colour). */
const theme = EditorView.theme(
  {
    "&": { height: "100%", backgroundColor: "var(--color-bg)", color: "var(--color-text)" },
    "&.cm-focused": { outline: "none" },
    ".cm-scroller": {
      fontFamily: "var(--font-code)",
      fontSize: "var(--editor-font-size, var(--font-size-code))",
      lineHeight: "var(--line-height-code)",
      overscrollBehavior: "contain",
    },
    ".cm-content": { padding: "var(--space-4) 0", caretColor: "var(--color-accent)" },
    ".cm-line": { padding: "0 var(--space-6)" },
    ".cm-gutters": { backgroundColor: "var(--color-sunken)", color: "var(--color-gutter)", border: "none" },
    ".cm-lineNumbers .cm-gutterElement": {
      boxSizing: "border-box",
      minWidth: "var(--size-gutter)",
      padding: "0 var(--space-5) 0 0",
      textAlign: "right",
    },
    ".cm-activeLine": { backgroundColor: "var(--color-card)" },
    ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--color-accent-2)" },
    ".cm-cursor, .cm-dropCursor": { borderLeft: "2px solid var(--color-accent)" },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": {
      backgroundColor: "var(--color-accent-a28)",
    },
    ".cm-matchingBracket, &.cm-focused .cm-matchingBracket": {
      backgroundColor: "var(--color-accent-a22)",
      color: "inherit",
      outline: "1px solid var(--color-accent-a28)",
    },
    ".cm-nonmatchingBracket, &.cm-focused .cm-nonmatchingBracket": { backgroundColor: "var(--color-danger-a30)" },
  },
  { dark: true },
);

/** Hardware keys: the same smart Enter, Tab and backspace as the on-screen keys. */
const key = (command: Command) => (view: EditorView) => run(view, command);
const smartKeys = keymap.of([
  { key: "Enter", run: key(smartEnter) },
  { key: "Tab", run: key(indent), shift: key(outdent) },
  { key: "Backspace", run: key(smartBackspace) },
]);

/** While a file is still opening it can't be edited. */
export function readOnly(on: boolean): Extension {
  return [EditorState.readOnly.of(on), EditorView.editable.of(!on)];
}

/** Everything a file's editor state needs. A new file gets a new state (and its own undo history). */
export function editorExtensions(path: string | null, ...more: Extension[]): Extension[] {
  const language = languageFor(path);
  return [
    lineNumbers(),
    highlightActiveLine(),
    highlightActiveLineGutter(),
    drawSelection({ cursorBlinkRate: 1000 }),
    history(),
    bracketMatching(),
    closeBrackets(),                                   // a hardware keyboard pairs like the on-screen keys
    syntaxHighlighting(highlight),
    language ?? [],
    theme,
    conflictMarkers,
    correctedMark,
    smartKeys,
    keymap.of([...historyKeymap, ...defaultKeymap]),
    straightQuotes(path),
    EditorState.tabSize.of(4),
    EditorView.contentAttributes.of({
      inputmode: "none",                                // Tether's keyboard, not the phone's
      autocapitalize: "off",
      autocorrect: "off",
      spellcheck: "false",
      "aria-label": "File contents",
    }),
    ...more,
  ];
}
