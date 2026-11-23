import { useId } from "react";
import styles from "./Logo.module.css";
import { cx } from "./cx";

export type LogoState = "idle" | "loading" | "error";

export interface LogoProps {
  /** Height in px; the width follows the mark's proportions. */
  size?: number;
  /**
   * idle: still. loading: the three bars light up in turn (connecting, loading files).
   * error: dimmed and still (offline, nothing found). Used instead of icon tiles on those states.
   */
  state?: LogoState;
  /** Accessible name. Pass an empty string when the text next to it already says it. */
  label?: string;
  className?: string;
}

/** The mark: three stacked parallelograms with an orange gradient (from the Splash board). */
export function Logo({ size = 48, state = "idle", label = "Tether", className }: LogoProps) {
  const gradient = useId();
  const decorative = label === "";
  return (
    <svg
      className={cx(styles.logo, styles[state], className)}
      width={(size * 947) / 973}
      height={size}
      viewBox="154 138 947 973"
      data-state={state}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
      aria-busy={state === "loading" || undefined}
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className={styles.from} />
          <stop offset="1" className={styles.to} />
        </linearGradient>
      </defs>
      <g fill={`url(#${gradient})`}>
        <path className={styles.bar} d="M286 138H643L512 463H154Z" />
        <path className={styles.bar} d="M512 463H874L741 787H381Z" />
        <path className={styles.bar} d="M739 788H1101L970 1111H608Z" />
      </g>
    </svg>
  );
}

/** The "Tether" wordmark used in the app header (82 x 18 on the boards). */
export function Wordmark({ className }: { className?: string }) {
  return (
    // A static export can't optimise images, and this one is a fixed 2x PNG.
    // eslint-disable-next-line @next/next/no-img-element
    <img className={cx(styles.wordmark, className)} src="/brand/wordmark.png" alt="Tether" width={82} height={18} />
  );
}
