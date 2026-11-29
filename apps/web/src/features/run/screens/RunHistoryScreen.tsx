"use client";

import { useEffect, useState, type ReactNode } from "react";
import { IconButton } from "@/components/IconButton";
import { Tile, type TileTone } from "@/components/Tile";
import { useStore } from "@/core/store/createStore";
import { CheckIcon, ChevronLeftIcon, CloseIcon, LockIcon, RefreshIcon, WarningIcon } from "@/design/icons";
import { LABELS, when } from "../describe";
import { verdict, type RunStore, type Verdict } from "../store";
import styles from "./RunHistoryScreen.module.css";

export interface RunHistoryScreenProps {
  run: RunStore;
  /** Show one run in full (board RunLive). */
  onOpen: (id: string) => void;
  onClose: () => void;
}

const LOOK: Record<Verdict, { tone: TileTone; icon: ReactNode }> = {
  waiting: { tone: "orange", icon: <LockIcon size={20} /> },
  running: { tone: "orange", icon: <RefreshIcon size={20} /> },
  passed: { tone: "green", icon: <CheckIcon size={20} /> },
  failed: { tone: "red", icon: <WarningIcon size={20} /> },
  timeout: { tone: "red", icon: <WarningIcon size={20} /> },
  denied: { tone: "red", icon: <LockIcon size={20} /> },
  blocked: { tone: "red", icon: <LockIcon size={20} /> },
  stopped: { tone: "grey", icon: <CloseIcon size={20} /> },
};

/** Board: RunHistory. The PC's last runs, newest first, from any phone; a run still going counts up. */
export function RunHistoryScreen({ run, onOpen, onClose }: RunHistoryScreenProps) {
  const runs = useStore(run.store, (s) => s.runs);
  const history = useStore(run.store, (s) => s.history);
  const [now, setNow] = useState(() => Date.now());
  const going = runs.some((r) => r.state !== "done");

  useEffect(() => {
    void run.loadHistory();
  }, [run]);

  useEffect(() => {
    if (!going) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [going]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <section className={styles.screen} aria-label="Run history">
      <header className={styles.header}>
        <IconButton label="Back to Run" look="plain" onClick={onClose}>
          <ChevronLeftIcon />
        </IconButton>
        <h1 className={styles.title}>Run history</h1>
      </header>

      <div className={styles.body}>
        {runs.length === 0 ? (
          <p className={styles.note} aria-live="polite">
            {history === "loading" || history === "idle"
              ? "Loading runs…"
              : history === "error"
                ? "Couldn't load the runs."
                : "No runs yet. What you run from the Run tab shows up here."}
          </p>
        ) : (
          <ul className={styles.list}>
            {runs.map((entry) => {
              const state = verdict(entry);
              const look = LOOK[state];
              return (
                <li key={entry.id}>
                  <button type="button" className={styles.row} onClick={() => onOpen(entry.id)}>
                    <Tile tone={look.tone} size={36} className={state === "running" ? styles.spin : undefined}>
                      {look.icon}
                    </Tile>
                    <span className={styles.text}>
                      <code className={styles.command}>{entry.command}</code>
                      <span className={styles.meta}>{when(entry, now)}</span>
                    </span>
                    <span className={styles.state} data-verdict={state}>{LABELS[state]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
