import type { ReactNode } from "react";
import { Logo, type LogoState } from "./Logo";
import styles from "./EmptyState.module.css";

export interface EmptyStateProps {
  title: ReactNode;
  children?: ReactNode;
  /** The logo stands in for an icon tile on loading, empty and error states. */
  logo?: LogoState;
  actions?: ReactNode;
}

export function EmptyState({ title, children, logo = "idle", actions }: EmptyStateProps) {
  return (
    <section className={styles.empty}>
      <Logo size={56} state={logo} label="" />
      <h1 className={styles.title}>{title}</h1>
      {children && <p className={styles.text}>{children}</p>}
      {actions && <div className={styles.actions}>{actions}</div>}
    </section>
  );
}
