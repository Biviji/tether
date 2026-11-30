"use client";

import { useState, type ReactNode } from "react";
import styles from "./Presence.module.css";
import { usePresence } from "./usePresence";

export interface PresenceProps<T> {
  /** What to show; null or false hides it, with an animation out. */
  value: T | null | false;
  /** Renders the value. While leaving it gets the last value shown, so the screen stays whole. */
  children: (value: T) => ReactNode;
  /** "push": a screen that slides in from the right over the view and back out. */
  kind?: "push";
}

/**
 * A screen over the view that animates in and out, for the ones the page shows by state
 * (Diff, Commit, History, Search, RunHistory, RunLive). The wrapper takes no space
 * (display: contents); the animation is on the screen it wraps.
 */
export function Presence<T>({ value, children, kind = "push" }: PresenceProps<T>) {
  const show = value !== null && value !== false;
  const { mounted, leaving, track } = usePresence(show);
  const [last, setLast] = useState<T | null>(show ? value : null);
  if (show && value !== last) setLast(value);
  const current = show ? value : last;
  if (!mounted || current === null) return null;
  return (
    <div ref={track} className={styles[kind]} data-leaving={leaving || undefined} inert={leaving}>
      {children(current)}
    </div>
  );
}
