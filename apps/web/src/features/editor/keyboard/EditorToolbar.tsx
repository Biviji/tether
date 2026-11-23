import type { MouseEvent, PointerEvent } from "react";
import { cx } from "@/components/cx";
import { haptic } from "@/core/haptics";
import styles from "./EditorToolbar.module.css";

export type ToolbarAction = "undo" | "redo" | "save";

/** Board: the Undo / Redo / Find / Save / Run row above the keyboard. Find and Run come later. */
export function EditorToolbar({ onAction }: { onAction: (action: ToolbarAction) => void }) {
  const act = (action: ToolbarAction) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();                     // keep focus and caret in the code
      haptic();
      onAction(action);
    },
    onMouseDown: (e: MouseEvent<HTMLButtonElement>) => e.preventDefault(),   // Safari moves focus here
  });
  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Editor actions">
      <button type="button" tabIndex={-1} className={styles.button} {...act("undo")}>Undo</button>
      <button type="button" tabIndex={-1} className={styles.button} {...act("redo")}>Redo</button>
      <button type="button" tabIndex={-1} className={styles.button} disabled title="Search in files arrives with step 1.4">Find</button>
      <button type="button" tabIndex={-1} className={styles.button} {...act("save")}>Save</button>
      <button type="button" tabIndex={-1} className={cx(styles.button, styles.hot)} disabled title="Running code arrives in v0.4">Run</button>
    </div>
  );
}
