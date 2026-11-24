import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { RefreshIcon } from "@/design/icons";
import type { ConnectionStatus } from "../store";
import styles from "./screens.module.css";

type Reason = Extract<ConnectionStatus, "no-token" | "unauthorized" | "incompatible">;

const COPY: Record<Reason, { title: string; text: string; steps: Array<[string, string]> }> = {
  "no-token": {
    title: "No computer linked yet",
    text: "Start Tether on the computer that has your code, then open the link it shows.",
    steps: [
      ["Start the agent", "In the tether folder run scripts\\dev.ps1 (Windows) or scripts/dev.sh."],
      ["Scan the QR code", "It appears in the terminal. Your phone and PC must be on the same Wi-Fi."],
      ["Add it to your home screen", "From the page the link opens, so the icon remembers it. Opened from an old icon? Remove it and add it again from the link."],
    ],
  },
  unauthorized: {
    title: "This link has expired",
    text: "The computer made a new secret link, so this one no longer works.",
    steps: [
      ["Find the new link", "It's printed in the terminal where the agent runs."],
      ["Scan its QR code", "This page then opens with the new link."],
    ],
  },
  incompatible: {
    title: "Update needed",
    text: "Your computer runs a version of Tether this page can't talk to.",
    steps: [["Update both", "Run scripts\\update.ps1 (or update.sh) on the computer, then reload this page."]],
  },
};

/** Board: NoComputer. Shown instead of the app when there is no usable link. */
export function NoComputerScreen({ reason, onRetry }: { reason: Reason; onRetry?: () => void }) {
  const copy = COPY[reason];
  return (
    <div className={styles.noComputer}>
      <EmptyState
        title={copy.title}
        logo="error"
        actions={
          onRetry && (
            <Button variant="primary" size="large" block icon={<RefreshIcon size={18} />} onClick={onRetry}>
              Check again
            </Button>
          )
        }
      >
        {copy.text}
      </EmptyState>
      <ol className={styles.howTo}>
        {copy.steps.map(([title, text], i) => (
          <li key={title} className={styles.howToStep}>
            <span className={styles.howToNumber} aria-hidden="true">{i + 1}</span>
            <div>
              <div className={styles.howToTitle}>{title}</div>
              <div className={styles.howToText}>{text}</div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
