/**
 * The underline under a word that autocorrect just fixed, like the phone's own keyboard
 * shows: a hint that the word was changed, and that the suggestion bar can change it back.
 * It goes away with the next edit.
 */
import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";

/** Underline [from, to); null takes the underline away. */
export const markCorrected = StateEffect.define<{ from: number; to: number } | null>();

const underline = Decoration.mark({ class: "cm-corrected" });

export const correctedMark = [
  StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(marks, tr) {
      for (const effect of tr.effects) {
        if (effect.is(markCorrected)) {
          return effect.value ? Decoration.set([underline.range(effect.value.from, effect.value.to)]) : Decoration.none;
        }
      }
      return tr.docChanged ? Decoration.none : marks;
    },
    provide: (field) => EditorView.decorations.from(field),
  }),
  EditorView.baseTheme({
    ".cm-corrected": {
      textDecoration: "underline 2px var(--color-accent)",
      textUnderlineOffset: "3px",
    },
  }),
];
