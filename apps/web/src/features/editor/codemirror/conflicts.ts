import { RangeSetBuilder, StateField, type EditorState } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
import { PC_MARK, PHONE_MARK, SPLIT_MARK } from "../conflicts";

/** Colours the conflict markers the agent writes (modules/sync/merge.py) and each side between them. */
const MARK = Decoration.line({ class: "cm-conflict-mark" });
const PHONE = Decoration.line({ class: "cm-conflict-phone" });
const PC = Decoration.line({ class: "cm-conflict-pc" });

function find(state: EditorState): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  let side: Decoration | null = null;
  let from = 0;
  for (const text of state.doc.iterLines()) {
    if (text === PHONE_MARK) {
      builder.add(from, from, MARK);
      side = PHONE;
    } else if (text === SPLIT_MARK && side === PHONE) {
      builder.add(from, from, MARK);
      side = PC;
    } else if (text === PC_MARK && side) {
      builder.add(from, from, MARK);
      side = null;
    } else if (side) {
      builder.add(from, from, side);
    }
    from += text.length + 1;
  }
  return builder.finish();
}

export const conflictMarkers = [
  StateField.define<DecorationSet>({
    create: find,
    update: (marks, tr) => (tr.docChanged ? find(tr.state) : marks),
    provide: (field) => EditorView.decorations.from(field),
  }),
  EditorView.theme({
    ".cm-conflict-mark": { color: "var(--color-danger-2)", backgroundColor: "var(--color-danger-a14)" },
    ".cm-conflict-phone": { backgroundColor: "var(--color-accent-a14)" },
    ".cm-conflict-pc": { backgroundColor: "var(--color-ok-a14)" },
  }),
];
