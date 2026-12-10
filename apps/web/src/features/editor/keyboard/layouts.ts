/**
 * The on-screen keyboard's boards, laid out like the iPhone's own so the fingers already
 * know where everything is: ABC (letters), 123 (digits and common punctuation) and #+=
 * (brackets and operators). The coding extras sit where the iPhone has keys a code
 * editor doesn't need: Tab in place of the emoji key, the arrows in place of the currency
 * keys, Dup on the #+= board.
 *
 * A key either types `text` or runs `action`. A long press types `alt` or runs `hold`, and
 * the key shows that in its corner (`holdLabel` for an action). `flex` is the key's width
 * relative to a plain key.
 */

export type Board = "letters" | "numbers" | "symbols";

export type KeyAction =
  | "tab" | "outdent" | "backspace" | "enter" | "space" | "dup"
  | "left" | "right" | "up" | "down" | "shift" | Board;

export interface KeySpec {
  id: string;
  label: string;
  text?: string;
  action?: KeyAction;
  alt?: string;
  hold?: KeyAction;
  holdLabel?: string;
  flex?: number;
  /** Text label in the UI font with stripes (board .key.lb). */
  word?: boolean;
  /** The orange key (board .key.hot). */
  hot?: boolean;
  /** Repeats while held (backspace, arrows). */
  repeat?: boolean;
  aria?: string;
}

const ch = (text: string, alt?: string, flex?: number): KeySpec => ({ id: text, label: text, text, alt, flex });
const chars = (text: string, alts = "", flex?: number) =>
  [...text].map((c, i) => ch(c, alts[i] && alts[i] !== " " ? alts[i] : undefined, flex));

const backspace: KeySpec = {
  id: "backspace", label: "⌫", action: "backspace", hot: true, word: true, repeat: true, flex: 1.4,
  aria: "Smart backspace",
};
const board = (to: Board, label: string, aria: string, flex = 1.4): KeySpec =>
  ({ id: to, label, action: to, word: true, flex, aria });
const arrow = (action: "left" | "down" | "up" | "right", label: string): KeySpec =>
  ({ id: action, label, action, repeat: true, aria: action[0].toUpperCase() + action.slice(1) });

/** The bottom row of every board: board switch, Tab (where the emoji key is), space, return. */
const bottom = (to: Board, label: string, aria: string): KeySpec[] => [
  board(to, label, aria, 1.25),
  { id: "tab", label: "Tab", action: "tab", hold: "outdent", holdLabel: "⇤", word: true, flex: 1.25, aria: "Indent" },
  { id: "space", label: "space", action: "space", word: true, flex: 5, aria: "Space, drag to move the cursor" },
  { id: "enter", label: "return", action: "enter", word: true, flex: 2.5, aria: "Enter" },
];

export const LETTERS_LAYOUT: KeySpec[][] = [
  chars("qwertyuiop", "1234567890"),
  chars("asdfghjkl", "@#$%^&*()"),
  [
    { id: "shift", label: "⇧", action: "shift", word: true, flex: 1.4, aria: "Shift" },
    ...chars("zxcvbnm", "~?!`'\":"),
    backspace,
  ],
  bottom("numbers", "123", "Numbers and punctuation"),
];

export const NUMBERS_LAYOUT: KeySpec[][] = [
  chars("1234567890"),
  chars("-/:;()$&@\"", "_\\= [] | `"),
  [board("symbols", "#+=", "More symbols"), ...chars(".,?!'", "", 1.4), backspace],
  bottom("letters", "ABC", "Letters"),
];

export const SYMBOLS_LAYOUT: KeySpec[][] = [
  chars("[]{}#%^*+="),
  [...chars("_\\|~<>"), arrow("left", "←"), arrow("down", "↓"), arrow("up", "↑"), arrow("right", "→")],
  [
    board("numbers", "123", "Numbers and punctuation"),
    ...chars(".,`", "", 1.4),
    { id: "dup", label: "Dup", action: "dup", word: true, flex: 2.8, aria: "Duplicate line" },
    backspace,
  ],
  bottom("letters", "ABC", "Letters"),
];

export const LAYOUTS: Record<Board, KeySpec[][]> = {
  letters: LETTERS_LAYOUT,
  numbers: NUMBERS_LAYOUT,
  symbols: SYMBOLS_LAYOUT,
};

/** What each board is called (the keyboard's accessible name). */
export const BOARD_NAMES: Record<Board, string> = {
  letters: "Letter keys",
  numbers: "Number keys",
  symbols: "Symbol keys",
};

/** Row 2 of the letters is inset by half a key, like a real keyboard. */
export const INSET_ROWS: Partial<Record<Board, ReadonlySet<number>>> = { letters: new Set([1]) };
