import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import styles from "./IconButton.module.css";
import { cx } from "./cx";

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: an icon has no visible text. */
  label: string;
  children: ReactNode;
  /** "plain" drops the textured tile, for buttons inside rows. */
  look?: "tile" | "plain";
}

/** A 40 x 40 textured square with an icon (board .ib on Files and Main). */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, children, look = "tile", className, type = "button", ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} aria-label={label} title={label} className={cx(styles.button, styles[look], className)} {...rest}>
      {children}
    </button>
  );
});
