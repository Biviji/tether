import { cx } from "@/components/cx";
import { MonitorIcon } from "@/design/icons";
import type { ConnectionStatus } from "../store";
import styles from "./StatusPill.module.css";

type Tone = "ok" | "warn" | "bad" | "none";

const LOOK: Record<ConnectionStatus, { tone: Tone; label: string }> = {
  online: { tone: "ok", label: "PC connected" },
  connecting: { tone: "warn", label: "Connecting" },
  offline: { tone: "bad", label: "PC offline" },
  "no-token": { tone: "none", label: "No PC" },
  unauthorized: { tone: "none", label: "Link expired" },
  incompatible: { tone: "none", label: "Update needed" },
};

/** The connection pill in the header (boards: Main, Connecting, Offline, NoComputer). */
export function StatusPill({ status }: { status: ConnectionStatus }) {
  const { tone, label } = LOOK[status];
  return (
    <div className={cx(styles.pill, styles[tone])} role="status" aria-live="polite" data-tone={tone}>
      <MonitorIcon size={15} className={styles.icon} />
      <span>{label}</span>
      <span className={styles.dot} aria-hidden="true" />
    </div>
  );
}
