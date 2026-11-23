import type { ButtonHTMLAttributes } from "react";
import styles from "./Toggle.module.css";
import { cx } from "./cx";

export interface ToggleProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible name, when no visible <label> points at the toggle. */
  label?: string;
}

/** An on/off switch (board .tg, glass variant). */
export function Toggle({ checked, onChange, label, className, disabled, ...rest }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={cx(styles.toggle, checked && styles.on, className)}
      onClick={() => onChange(!checked)}
      {...rest}
    >
      <i className={styles.knob} aria-hidden="true" />
    </button>
  );
}
