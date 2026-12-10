"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import { haptic } from "@/core/haptics";
import { GHOST_CLICK_MS } from "./Keyboard";
import styles from "./SuggestionBar.module.css";

const SLOTS = 3;

export interface Suggestion {
  /** What the slot shows; `quoted` puts it in quotes, the phone's "keep what I typed". */
  label: string;
  quoted?: boolean;
  /** best: the top completion (accent text); fix: what autocorrect will type (a filled pill). */
  tone?: "best" | "fix";
  /** For screen readers, e.g. "Complete as return". */
  aria: string;
  pick: () => void;
}
const now = () => Date.now();

/**
 * The strip above the keys, the phone's QuickType bar: up to three completions for the
 * word being typed, best on the left. When autocorrect has a fix it shows the phone's
 * three: "what you typed" (keep it), the fix in a pill (space types it), one more. It always keeps its height, empty or not, so the keys never move under the
 * fingers while typing. A pick acts on touch-down, like the keys, keeping the caret in the code.
 */
export function SuggestionBar({ items }: { items: Suggestion[] }) {
  const root = useRef<HTMLDivElement>(null);
  /** The picked word is replaced under the finger; its echo click must not pick the next one. */
  const lastPointerAt = useRef(-Infinity);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const stopNative = (e: TouchEvent) => e.preventDefault();
    el.addEventListener("touchstart", stopNative, { passive: false });
    return () => el.removeEventListener("touchstart", stopNative);
  }, []);

  const slots = Array.from({ length: SLOTS }, (_, i) => items[i]);
  const down = (item: Suggestion) => (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    lastPointerAt.current = now();
    haptic();
    item.pick();
  };
  const click = (item: Suggestion) => () => {
    if (now() - lastPointerAt.current < GHOST_CLICK_MS) return;
    item.pick();                                         // screen reader or hardware keyboard
  };

  return (
    <div ref={root} className={styles.bar} role="toolbar" aria-label="Suggestions">
      {slots.map((item, i) =>
        item ? (
          <button
            key={i}
            type="button"
            tabIndex={-1}
            className={styles.word}
            data-tone={item.tone}
            aria-label={item.aria}
            onPointerDown={down(item)}
            onClick={click(item)}
            onMouseDown={(e) => e.preventDefault()}
          >
            <span className={styles.label}>{item.quoted ? `“${item.label}”` : item.label}</span>
          </button>
        ) : (
          <span key={i} className={styles.empty} aria-hidden="true" />
        ),
      )}
    </div>
  );
}
