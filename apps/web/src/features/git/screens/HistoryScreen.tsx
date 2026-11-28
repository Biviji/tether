"use client";

import { useEffect, useState } from "react";
import { IconButton } from "@/components/IconButton";
import { useStore } from "@/core/store/createStore";
import { ChevronLeftIcon } from "@/design/icons";
import type { GitStore } from "../store";
import { ago } from "../time";
import styles from "./HistoryScreen.module.css";

export interface HistoryScreenProps {
  git: GitStore;
  onClose: () => void;
}

/**
 * Board: History. The branch's commits, newest first, as a timeline. An orange dot is a commit
 * that isn't on the remote yet (what Push would send); grey ones are already there.
 */
export function HistoryScreen({ git, onClose }: HistoryScreenProps) {
  const log = useStore(git.store, (s) => s.log);
  const branch = useStore(git.store, (s) => s.status?.branch ?? null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void git.loadLog().then((ok) => setFailed(!ok));
  }, [git]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <section className={styles.screen} aria-label="History">
      <header className={styles.header}>
        <IconButton label="Back to Git" look="plain" onClick={onClose}>
          <ChevronLeftIcon />
        </IconButton>
        <h1 className={styles.title}>History</h1>
        {branch && <span className={styles.branch}>{branch}</span>}
      </header>

      <div className={styles.body}>
        {log === null ? (
          <p className={styles.note} aria-live="polite">{failed ? "Couldn't load the history." : "Loading the history…"}</p>
        ) : log.length === 0 ? (
          <p className={styles.note}>No commits yet. Your first commit shows up here.</p>
        ) : (
          <ol className={styles.list}>
            {log.map((commit) => (
              <li key={commit.hash} className={styles.commit} data-pushed={commit.pushed}>
                <span className={styles.dot} aria-hidden="true" />
                <span className={styles.subject}>{commit.subject}</span>
                <span className={styles.meta}>
                  <code>{commit.short}</code> · {commit.mine ? "You" : commit.author} · {ago(commit.date)}
                  {!commit.pushed && <span className="visually-hidden"> · not pushed yet</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
