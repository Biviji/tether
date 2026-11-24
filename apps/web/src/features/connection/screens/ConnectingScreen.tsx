import { GlassCard } from "@/components/GlassCard";
import { Logo } from "@/components/Logo";
import { cx } from "@/components/cx";
import styles from "./screens.module.css";

export type StepState = "done" | "active" | "pending";

/** Board: Connecting. On the local network there is no relay, so the steps are the socket and the file list. */
export function ConnectingScreen({ socket, files }: { socket: StepState; files: StepState }) {
  return (
    <section className={styles.connecting} aria-busy="true" aria-label="Connecting to your PC">
      <GlassCard className={styles.card}>
        <div className={styles.cardInner}>
          <Logo size={64} state="loading" label="" />
          <h1 className={styles.cardTitle}>Finding your PC</h1>
          <p className={styles.cardText}>This usually takes a few seconds.</p>
          <ol className={styles.steps}>
            <Step state={socket}>Reaching your PC</Step>
            <Step state={files}>Loading your files</Step>
          </ol>
        </div>
      </GlassCard>
      <div className={styles.skeleton} aria-hidden="true">
        {[0, 1, 1, 1, 2, 2, 2, 1, 1, 0].map((depth, i) => (
          <div key={i} className={styles.skeletonRow} style={{ paddingLeft: `calc(var(--space-7) + ${depth} * var(--space-9))` }}>
            <i />
            <b style={{ width: `${40 + ((i * 37) % 50)}%` }} />
          </div>
        ))}
      </div>
    </section>
  );
}

function Step({ state, children }: { state: StepState; children: string }) {
  return (
    <li className={cx(styles.step, styles[`step-${state}`])} data-state={state}>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" className={styles.stepIcon}>
        <circle cx="10" cy="10" r="8" strokeWidth="1.4" />
        {state === "done" && <path d="M6.5 10.2l2.4 2.4 4.6-4.8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
        {state === "active" && <circle cx="10" cy="10" r="2.5" className={styles.stepDot} />}
      </svg>
      <span>{children}</span>
      <span className="visually-hidden">{state === "done" ? " (done)" : state === "active" ? " (in progress)" : ""}</span>
    </li>
  );
}
