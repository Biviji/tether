/**
 * Word completion for the on-screen keyboard, the "QuickType" of a phone keyboard but for
 * code. The words come from the open file itself plus the language's keywords, so
 * names you already used are one tap away. A slip of the finger is forgiven: "retrun"
 * still offers "return".
 *
 * And, like a phone, it autocorrects: a finished word that isn't a name in the file or
 * a keyword, but is a slip away from exactly one, is fixed when the word ends (see
 * correction()).
 *
 * Also predicts which letter is likely next, so the keyboard can make those keys a
 * little easier to hit (see keyboard/targeting.ts).
 */

const WORD_CHAR = /[A-Za-z0-9_$]/;
const WORDS = /[A-Za-z_$][A-Za-z0-9_$]*/g;
const MIN_WORD = 2;                       // shorter names are faster to type than to pick
const KEYWORD_WEIGHT = 0.5;               // a keyword you haven't used yet ranks after your own names

interface Language {
  keywords: string[];
  /** Keywords that are always followed by a space. */
  spaced: Set<string>;
}

const PYTHON: Language = {
  keywords: [
    "False", "None", "True", "and", "as", "assert", "async", "await", "break", "class", "continue",
    "def", "del", "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in",
    "is", "lambda", "nonlocal", "not", "or", "pass", "raise", "return", "try", "while", "with", "yield",
    "self", "print", "len", "range", "enumerate", "zip", "map", "filter", "sorted", "reversed", "list",
    "dict", "set", "tuple", "int", "str", "float", "bool", "isinstance", "super", "min", "max", "sum",
    "abs", "open", "any", "all", "append", "items", "keys", "values", "__init__", "__name__",
  ],
  spaced: new Set([
    "and", "as", "assert", "async", "await", "class", "def", "del", "elif", "except", "for", "from",
    "global", "if", "import", "in", "is", "lambda", "nonlocal", "not", "or", "raise", "return",
    "while", "with", "yield",
  ]),
};

const JAVASCRIPT: Language = {
  keywords: [
    "async", "await", "break", "case", "catch", "class", "const", "continue", "default", "delete",
    "else", "export", "extends", "false", "finally", "for", "from", "function", "if", "implements",
    "import", "in", "instanceof", "interface", "let", "new", "null", "of", "return", "static", "super",
    "switch", "this", "throw", "true", "try", "type", "typeof", "undefined", "var", "while", "yield",
    "console", "log", "length", "push", "map", "filter", "forEach", "reduce", "Promise", "string",
    "number", "boolean", "document", "window", "JSON",
  ],
  spaced: new Set([
    "async", "await", "case", "class", "const", "delete", "export", "extends", "from", "function",
    "implements", "import", "in", "instanceof", "interface", "let", "new", "of", "return", "throw",
    "type", "typeof", "var", "yield",
  ]),
};

const NONE: Language = { keywords: [], spaced: new Set() };

export function languageOf(path: string | null): Language {
  const ext = /\.([a-z0-9]+)$/i.exec(path ?? "")?.[1]?.toLowerCase();
  if (ext === "py" || ext === "pyw") return PYTHON;
  if (ext && ["js", "jsx", "mjs", "cjs", "ts", "tsx"].includes(ext)) return JAVASCRIPT;
  return NONE;
}

/** The word around the caret: [start, end) and the part before the caret. */
export function wordAt(text: string, caret: number): { start: number; end: number; prefix: string } {
  let start = caret;
  while (start > 0 && WORD_CHAR.test(text[start - 1])) start--;
  let end = caret;
  while (end < text.length && WORD_CHAR.test(text[end])) end++;
  // A number is not a name: 12 or 0x1f offer nothing.
  if (/^[0-9]/.test(text.slice(start, caret))) return { start: caret, end: caret, prefix: "" };
  return { start, end, prefix: text.slice(start, caret) };
}

export type Vocabulary = Map<string, number>;

/**
 * Every name in the text with how often it appears, plus the keywords. The word being
 * typed is left out, or "retu" would suggest itself.
 */
export function vocabulary(text: string, path: string | null, skip?: { start: number; end: number }): Vocabulary {
  const source = skip ? text.slice(0, skip.start) + " " + text.slice(skip.end) : text;
  const words: Vocabulary = new Map();
  for (const [word] of source.matchAll(WORDS)) {
    if (word.length >= MIN_WORD) words.set(word, (words.get(word) ?? 0) + 1);
  }
  for (const keyword of languageOf(path).keywords) {
    if (!words.has(keyword)) words.set(keyword, KEYWORD_WEIGHT);
  }
  return words;
}

/** Damerau-Levenshtein distance (a swap of two neighbours counts as one slip). */
export function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** How many slips a typed prefix of this length may contain. */
const allowedSlips = (length: number) => (length >= 6 ? 2 : length >= 3 ? 1 : 0);

/** Does `word` start with something within `slips` edits of `prefix`? */
function nearPrefix(prefix: string, word: string, slips: number): boolean {
  for (let n = prefix.length - slips; n <= prefix.length + slips; n++) {
    if (n < 1 || n > word.length) continue;
    if (editDistance(prefix, word.slice(0, n)) <= slips) return true;
  }
  return false;
}

/**
 * Up to `limit` completions for `prefix`, best first: names that start with it exactly,
 * then ignoring case, then names it is a slip away from. More used names rank higher.
 */
export function suggest(prefix: string, words: Vocabulary, limit = 3): string[] {
  if (!prefix) return [];
  const lower = prefix.toLowerCase();
  const slips = allowedSlips(prefix.length);
  const ranked: Array<{ word: string; tier: number; count: number }> = [];
  for (const [word, count] of words) {
    if (word === prefix) continue;
    const wordLower = word.toLowerCase();
    let tier: number;
    if (word.startsWith(prefix)) tier = 0;
    else if (wordLower.startsWith(lower)) tier = 1;
    else if (slips && word.length >= prefix.length - 1 && nearPrefix(lower, wordLower, slips)) tier = 2;
    else continue;
    ranked.push({ word, tier, count });
  }
  ranked.sort((a, b) => a.tier - b.tier || b.count - a.count || a.word.length - b.word.length || a.word.localeCompare(b.word));
  return ranked.slice(0, limit).map((r) => r.word);
}

/** Words shorter than this are never corrected: "fo" could be anything. */
export const MIN_CORRECT = 4;

/**
 * The word a finished `typed` word was most likely meant to be, or null to leave it alone.
 * Only a slip counts (one wrong, missing, extra or swapped letter; two in a long word),
 * with the same first letter: "fnction" is "function", "retrun" is "return". A word the
 * file already uses is never corrected, and neither is a shorter or longer version of a
 * known name ("nums" next to "num"), which is how new names are made. Case is left alone.
 */
export function correction(typed: string, words: Vocabulary): string | null {
  if (typed.length < MIN_CORRECT || words.has(typed)) return null;
  const lower = typed.toLowerCase();
  const slips = typed.length >= 7 ? 2 : 1;
  let best: string | null = null;
  let bestScore = Infinity;
  let bestCount = 0;
  for (const [word, count] of words) {
    if (Math.abs(word.length - typed.length) > slips) continue;
    const wordLower = word.toLowerCase();
    if (wordLower[0] !== lower[0] || wordLower.startsWith(lower) || lower.startsWith(wordLower)) continue;
    const score = editDistance(lower, wordLower);
    if (score > slips) continue;
    if (score < bestScore || (score === bestScore && count > bestCount)) {
      best = word;
      bestScore = score;
      bestCount = count;
    }
  }
  return best;
}

/**
 * How likely each letter is to come next after `prefix` (0..1, summing to 1), from the
 * names that start with it. Empty when nothing known starts that way.
 */
export function nextLetters(prefix: string, words: Vocabulary): Map<string, number> {
  const odds = new Map<string, number>();
  if (!prefix) return odds;
  const lower = prefix.toLowerCase();
  let total = 0;
  for (const [word, count] of words) {
    if (word.length <= prefix.length || !word.toLowerCase().startsWith(lower)) continue;
    const next = word[prefix.length].toLowerCase();
    odds.set(next, (odds.get(next) ?? 0) + count);
    total += count;
  }
  for (const [letter, weight] of odds) odds.set(letter, weight / total);
  return odds;
}

/** The text that replaces the word when a suggestion is picked (keywords like def get their space). */
export function completion(word: string, path: string | null, after: string): string {
  return languageOf(path).spaced.has(word) && after !== " " ? word + " " : word;
}
