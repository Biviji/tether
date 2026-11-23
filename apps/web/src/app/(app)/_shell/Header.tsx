import type { ReactNode } from "react";
import { Wordmark } from "@/components/Logo";
import styles from "./Shell.module.css";

/** Top bar: wordmark on the left, the connection pill (or other status) on the right. */
export function Header({ status }: { status?: ReactNode }) {
  return (
    <header className={styles.header}>
      <Wordmark />
      <div className={styles.spacer} />
      {status}
    </header>
  );
}
