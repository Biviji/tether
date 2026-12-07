/**
 * Shows the PC compiler's findings in the editor: underlines on the code, and the message of
 * the caret's line in the status bar (a phone has no hover for tooltips).
 *
 * The check runs after a pause in typing. An answer for text that changed meanwhile is dropped
 * by @codemirror/lint itself, and a failed check (offline, no compiler) just shows nothing.
 */
import { forEachDiagnostic, linter, type Diagnostic } from "@codemirror/lint";
import type { EditorState, Extension, Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { canCheck, type Checker, type Found } from "../check";

/** Milliseconds after the last keystroke before the PC is asked. */
export const CHECK_DELAY = 800;

const WORD = /[A-Za-z0-9_]/;

/** The compiler's line:column findings as ranges of `doc`: the word at the column, or one character. */
export function toDiagnostics(doc: Text, found: readonly Found[]): Diagnostic[] {
  return found.map((item) => {
    const line = doc.line(Math.min(Math.max(1, item.line), doc.lines));
    const from = line.from + Math.min(Math.max(0, item.column - 1), line.length);
    let to = from;
    while (to < line.to && WORD.test(doc.sliceString(to, to + 1))) to++;
    if (to === from) to = Math.min(from + 1, line.to);
    return { from, to, severity: item.severity, message: item.message, source: "compiler" };
  });
}

/**
 * The check for the file at `path`. `checker()` is read at each check, so the screen can pass
 * one once it knows the agent has it (null: not yet, or an agent older than protocol 0.6).
 */
export function syntaxCheck(path: string | null, checker: () => Checker | null): Extension {
  if (!canCheck(path)) return [];
  return [
    linter(
      async (view) => {
        const check = checker();
        if (!check) return [];
        const doc = view.state.doc;
        try {
          const result = await check(path, doc.toString());
          return toDiagnostics(doc, result.diagnostics);
        } catch {
          return [];
        }
      },
      { delay: CHECK_DELAY },
    ),
    checkTheme,
  ];
}

const ORDER = { error: 0, warning: 1, info: 2, hint: 3 } as const;

/** The most serious finding on the caret's line, for the status bar; null when there is none. */
export function problemAtCaret(state: EditorState): Pick<Diagnostic, "severity" | "message"> | null {
  const line = state.doc.lineAt(state.selection.main.head);
  const here: Diagnostic[] = [];
  forEachDiagnostic(state, (diagnostic, from) => {
    if (from >= line.from && from <= line.to) here.push(diagnostic);
  });
  const best = here.sort((a, b) => ORDER[a.severity] - ORDER[b.severity])[0];
  return best ? { severity: best.severity, message: best.message } : null;
}

/** Underlines in the board's colours instead of the library's own red and yellow. */
const checkTheme = EditorView.theme({
  ".cm-lintRange-error": { backgroundImage: "none", textDecoration: "underline wavy var(--color-danger-2)" },
  ".cm-lintRange-warning": { backgroundImage: "none", textDecoration: "underline wavy var(--color-accent-3)" },
  ".cm-lintRange-info": { backgroundImage: "none", textDecoration: "underline dotted var(--color-muted)" },
  ".cm-lintPoint:after": { borderBottomColor: "var(--color-danger-2)" },
  ".cm-tooltip-lint": { backgroundColor: "var(--color-card)", color: "var(--color-text)" },
});
