import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";
import styles from "./Input.module.css";
import { cx } from "./cx";

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label: string;
  /** Hide the label visually; it stays available to screen readers. */
  hideLabel?: boolean;
  icon?: ReactNode;
  /** Shown under the field and announced; also marks the field invalid. */
  error?: string;
  hint?: string;
  mono?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hideLabel = false, icon, error, hint, mono = false, className, id, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const noteId = `${inputId}-note`;
  const note = error ?? hint;
  return (
    <div className={cx(styles.field, className)}>
      <label htmlFor={inputId} className={cx(styles.label, hideLabel && "visually-hidden")}>
        {label}
      </label>
      <div className={cx(styles.box, error && styles.invalid)}>
        {icon && <span className={styles.icon} aria-hidden="true">{icon}</span>}
        <input
          ref={ref}
          id={inputId}
          className={cx(styles.input, mono && styles.mono)}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? noteId : undefined}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          {...rest}
        />
      </div>
      {note && (
        <div id={noteId} className={cx(styles.note, error && styles.error)} role={error ? "alert" : undefined}>
          {note}
        </div>
      )}
    </div>
  );
});
