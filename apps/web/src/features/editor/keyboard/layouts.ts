/**
 * The on-screen keyboards (boards: Main for code, Letters for letters).
 *
 * A key either types `text` or runs `action`. `alt` is typed on a long press and shown in
 * the key's corner: the boards mark long-press keys with a dot. Digits and the operators
 * the boards have no key for (+ - * / % ! ? < > & | ...) live there, so nothing needs the
 * phone's own keyboard. `flex` is the key's width relative to a plain key.
 */

export type KeyAction =
  | "tab" | "outdent" | "backspace" | "enter" | "space" | "dup"
  | "left" | "right" | "up" | "down" | "shift" | "letters" | "code";

export interface KeySpec {
  id: string;
  label: string;
  text?: string;
  action?: KeyAction;
  alt?: string;
  flex?: number;
  /** Text label in the UI font with stripes (board .key.lb). */
  word?: boolean;
  /** The orange key (board .key.hot). */
  hot?: boolean;
  /** Repeats while held (backspace, arrows). */
  repeat?: boolean;
  aria?: string;
}

const ch = (text: string, alt?: string): KeySpec => ({ id: text, label: text, text, alt });

export const CODE_LAYOUT: KeySpec[][] = [
  [
    { id: "tab", label: "Tab", action: "tab", word: true, flex: 1.4, aria: "Indent" },
    { id: "outdent", label: "S-Tab", action: "outdent", word: true, flex: 1.4, aria: "Outdent" },
    ch("(", "<"), ch(")", ">"), ch("[", "|"), ch("]", "\\"), ch("{", "&"), ch("}", "$"),
  ],
  [
    ch('"', "`"), ch("'", "?"), ch(":", ";"), ch("=", "+"), ch(".", "-"), ch(",", "*"), ch("@", "/"), ch("_", "%"),
  ],
  [
    { id: "left", label: "←", action: "left", repeat: true, aria: "Left" },
    { id: "down", label: "↓", action: "down", repeat: true, aria: "Down" },
    { id: "up", label: "↑", action: "up", repeat: true, aria: "Up" },
    { id: "right", label: "→", action: "right", repeat: true, aria: "Right" },
    { id: "backspace", label: "Smart ⌫", action: "backspace", hot: true, word: true, repeat: true, flex: 2.4, aria: "Smart backspace" },
  ],
  [
    { id: "letters", label: "Abc", action: "letters", word: true, flex: 1.2, aria: "Letters" },
    { id: "space", label: "‹ drag to move ›", action: "space", word: true, flex: 2, aria: "Space, drag to move the cursor" },
    { id: "dup", label: "Dup", action: "dup", word: true, aria: "Duplicate line" },
    ch("#", "!"),
    { id: "enter", label: "Enter", action: "enter", word: true, flex: 1.6 },
  ],
];

const DIGITS = "1234567890";

export const LETTERS_LAYOUT: KeySpec[][] = [
  "qwertyuiop".split("").map((l, i) => ch(l, DIGITS[i])),
  [..."asdfghjkl"].map((l, i) => ch(l, "@#$%^&*()"[i])),
  [
    { id: "shift", label: "⇧", action: "shift", word: true, flex: 1.5, aria: "Shift" },
    ...[..."zxcvbnm"].map((l, i) => ch(l, "~?!`'\":"[i])),
    { id: "backspace", label: "⌫", action: "backspace", hot: true, word: true, repeat: true, flex: 1.5, aria: "Smart backspace" },
  ],
  [
    { id: "code", label: "Code", action: "code", word: true, flex: 1.4, aria: "Code keys" },
    { id: "tab", label: "Tab", action: "tab", word: true, aria: "Indent" },
    { id: "space", label: "Space", action: "space", word: true, flex: 4, aria: "Space, drag to move the cursor" },
    { id: "enter", label: "Enter", action: "enter", word: true, flex: 1.8 },
  ],
];

/** Row 2 of Letters is inset on the board, like a real keyboard. */
export const INSET_ROWS = new Set([1]);
