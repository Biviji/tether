"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/Button";
import styles from "./OfflineBanner.module.css";

/** Board: Offline (the red box above the content). Counts down to the next attempt. */
export function OfflineBanner({ retryAt, onRetry, now = Date.now }: { retryAt: number | null; onRetry: () => void; now?: () => number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = retryAt === null ? null : Math.max(0, Math.ceil((retryAt - now()) / 1000));
  const when = seconds === null || seconds === 0 ? "Trying again now." : `Retrying in ${seconds} second${seconds === 1 ? "" : "s"}.`;

  return (
    <div className={styles.banner} role="alert">
      <div className={styles.text}>
        <div className={styles.title}>Can&apos;t reach your PC</div>
        <div className={styles.detail}>{when} Your edits stay on this phone and sync when it&apos;s back.</div>
      </div>
      <Button onClick={onRetry}>Retry now</Button>
    </div>
  );
}
