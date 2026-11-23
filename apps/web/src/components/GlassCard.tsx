import type { HTMLAttributes, ReactNode } from "react";
import styles from "./GlassCard.module.css";
import { cx } from "./cx";

export interface GlassCardProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /** "glass": translucent fill with a bright gradient edge and glow (board .gc).
   *  "solid": the plain card used for lists and steps (board .rw / .row). */
  tone?: "glass" | "solid";
  title?: ReactNode;
  children?: ReactNode;
}

export function GlassCard({ tone = "glass", title, className, children, ...rest }: GlassCardProps) {
  return (
    <div className={cx(styles.card, styles[tone], className)} {...rest}>
      {title && <div className={styles.title}>{title}</div>}
      {children && <div className={styles.body}>{children}</div>}
    </div>
  );
}
