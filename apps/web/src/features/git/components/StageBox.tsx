import styles from "./StageBox.module.css";

export interface StageBoxProps {
  state: "on" | "off" | "mixed";
  /** E.g. "Stage agent.py". */
  label: string;
  disabled?: boolean;
  onToggle: () => void;
}

/** The staged checkbox on a change (board Git, .box). */
export function StageBox({ state, label, disabled, onToggle }: StageBoxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state === "mixed" ? "mixed" : state === "on"}
      aria-label={label}
      title={state === "mixed" ? "Partly staged" : undefined}
      className={styles.box}
      data-state={state}
      disabled={disabled}
      onClick={onToggle}
    >
      <span className={styles.mark} />
    </button>
  );
}
