"use client";

import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/Button";
import { GlassCard } from "@/components/GlassCard";
import { Tile } from "@/components/Tile";
import { lastInput } from "@/core/inputMode";
import { useStore } from "@/core/store/createStore";
import { CheckIcon } from "@/design/icons";
import { plural } from "../feedback";
import type { GitStore } from "../store";
import styles from "./PushedCard.module.css";

const HOSTS: Record<string, string> = { "github.com": "GitHub", "gitlab.com": "GitLab", "bitbucket.org": "Bitbucket" };

/** "GitHub" for a github.com link; the agent only sends links for the hosts it knows. */
export function hostName(url: string): string {
  try {
    return HOSTS[new URL(url).hostname] ?? "the web";
  } catch {
    return "the web";
  }
}

/** Board: Pushed. What the last push sent and where, with a link to the commit on GitHub. */
export function PushedCard({ git }: { git: GitStore }) {
  const pushed = useStore(git.store, (s) => s.pushed);
  const done = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!pushed) return;
    // Like the sheets: keyboard users land on Done, a tap leaves nothing looking selected.
    (lastInput() === "key" ? done.current : card.current)?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") git.clearPushed();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [git, pushed]);

  if (!pushed) return null;
  const sent = pushed.commits === 0
    ? <>{pushed.target} already had every commit.</>
    : <>{plural(pushed.commits, "commit")} {pushed.commits === 1 ? "is" : "are"} now on <code>{pushed.target}</code>.</>;

  return (
    <div className={styles.scrim} onClick={(e) => e.target === e.currentTarget && git.clearPushed()}>
      <div ref={card} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={styles.frame}>
        <GlassCard className={styles.card}>
          <Tile tone="green" size={56} className={styles.tile}><CheckIcon size={22} /></Tile>
          <h2 id={titleId} className={styles.title}>Pushed to {pushed.remote}</h2>
          <p className={styles.text}>{sent}</p>
          <div className={styles.commit}>
            <span className={styles.subject}>{pushed.head.subject}</span>
            <code className={styles.hash}>{pushed.head.short}</code>
          </div>
          <div className={styles.actions}>
            <Button ref={done} variant="primary" size="large" block onClick={git.clearPushed}>Done</Button>
            {pushed.url && (
              <a className={styles.link} href={pushed.url} target="_blank" rel="noopener noreferrer">
                View on {hostName(pushed.url)}
              </a>
            )}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
