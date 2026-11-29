import type { MouseEvent, PointerEvent } from "react";
import { cx } from "@/components/cx";
import { haptic } from "@/core/haptics";
import styles from "./EditorToolbar.module.css";

export type ToolbarAction = "undo" | "redo" | "save" | "run";

/**
 * Board: the Undo / Redo / Find / Save / Run row above the keyboard. Find comes later. Run is
 * off when the open file isn't one the PC can run, or the PC is out of reach.
 */
export function EditorToolbar({ onAction, canRun }: { onAction: (action: ToolbarAction) => void; canRun: boolean }) {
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
      <button type="button" tabIndex={-1} className={cx(styles.button, styles.hot)} disabled={!canRun} {...act("run")}>Run</button>
    </div>
  );
}
