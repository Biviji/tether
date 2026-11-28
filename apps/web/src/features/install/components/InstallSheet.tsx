import { Button } from "@/components/Button";
import { Dialog } from "@/components/Dialog";
import { Tile } from "@/components/Tile";
import styles from "./InstallSheet.module.css";

const STEPS = [
  ["Tap the ", "Share", " button in your browser"],
  ["Choose ", "Add to Home Screen", ""],
  ["Tap ", "Add", ""],
] as const;

/**
 * Board: Install. How to add Tether to the home screen. A web page can't install itself on
 * iOS (Safari has no install prompt), so the board's Install button is "Got it" here.
 */
export function InstallSheet({ open, onLater, onDone }: { open: boolean; onLater: () => void; onDone: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onLater}
      title="Add Tether to Home Screen"
      description="Opens full screen, like a native app"
      leading={
        // A static export can't optimise images; this is the home-screen icon itself.
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.icon} src="/brand/apple-touch-icon.png" alt="" width={56} height={56} />
      }
      actions={
        <>
          <Button onClick={onLater}>Not now</Button>
          <Button variant="primary" onClick={onDone}>Got it</Button>
        </>
      }
    >
      <ol className={styles.steps}>
        {STEPS.map(([before, bold, after], i) => (
          <li key={bold} className={styles.step}>
            <Tile size={28} className={styles.number}>{i + 1}</Tile>
            <span>
              {before}
              <b>{bold}</b>
              {after}
            </span>
          </li>
        ))}
      </ol>
    </Dialog>
  );
}
