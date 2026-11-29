"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/IconButton";
import { useStore } from "@/core/store/createStore";
import { ChevronLeftIcon } from "@/design/icons";
import { Terminal } from "../components/Terminal";
import { footer, LABELS } from "../describe";
import { verdict, type RunStore } from "../store";
import styles from "./RunLiveScreen.module.css";

export interface RunLiveScreenProps {
  run: RunStore;
  id: string;
  online: boolean;
  onClose: () => void;
  /** Restart started a new run: show that one. */
  onSwitch: (id: string) => void;
}

/** Board: RunLive. One run in full: its command, whether it's still going, its output, Stop and Restart. */
export function RunLiveScreen({ run, id, online, onClose, onSwitch }: RunLiveScreenProps) {
  const entry = useStore(run.store, (s) => s.runs.find((r) => r.id === id) ?? null);
  const output = useStore(run.store, (s) => s.output[id]);
  const current = useStore(run.store, (s) => s.current);
  const [restarted, setRestarted] = useState(false);

  useEffect(() => {
    void run.loadOutput(id);
  }, [run, id]);

  // Follow the new run that Restart started.
  useEffect(() => {
    if (restarted && current && current !== id) onSwitch(current);
  }, [restarted, current, id, onSwitch]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const state = entry ? verdict(entry) : null;
  const shown = output ?? { text: "", at: 0 };

  return (
    <section className={styles.screen} aria-label="Running process">
      <header className={styles.header}>
        <IconButton label="Back to Run" look="plain" onClick={onClose}>
          <ChevronLeftIcon />
        </IconButton>
        <h1 className={styles.title}>{entry?.command || "Run"}</h1>
        {state && <span className={styles.pill} data-verdict={state}>{LABELS[state]}</span>}
      </header>

      <div className={styles.panel}>
        {entry ? (
          <Terminal
            label="Output"
            resetKey={id}
            command={entry.command}
            output={shown}
            earlier={shown.at > 0}
            footer={footer(entry)}
          />
        ) : (
          <p className={styles.note}>This run is no longer on your PC.</p>
        )}
      </div>

      <div className={styles.actions}>
        <Button
          variant="danger"
          size="large"
          block
          disabled={!online || !entry || entry.state === "done"}
          onClick={() => run.stop(id)}
        >
          Stop
        </Button>
        <Button
          variant="primary"
          size="large"
          block
          disabled={!online || !entry || restarted}
          onClick={() => setRestarted(run.restart(id))}
        >
          Restart
        </Button>
      </div>
    </section>
  );
}
