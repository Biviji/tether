"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import { haptic } from "@/core/haptics";
import { GHOST_CLICK_MS } from "./Keyboard";
import styles from "./SuggestionBar.module.css";

const SLOTS = 3;
const now = () => Date.now();

/**
 * The strip above the keys with up to three completions for the word being typed, best
 * on the left. Always the same height, so the code doesn't jump while you type. A pick
 * acts on touch-down, like the keys, keeping the caret in the code.
 */
export function SuggestionBar({ words, onPick }: { words: string[]; onPick: (word: string) => void }) {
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

  const slots = Array.from({ length: SLOTS }, (_, i) => words[i]);
  const down = (word: string) => (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    lastPointerAt.current = now();
    haptic();
    onPick(word);
  };
  const click = (word: string) => () => {
    if (now() - lastPointerAt.current < GHOST_CLICK_MS) return;
    onPick(word);                                        // screen reader or hardware keyboard
  };

  return (
    <div ref={root} className={styles.bar} role="toolbar" aria-label="Suggestions">
      {slots.map((word, i) =>
        word ? (
          <button
            key={i}
            type="button"
            tabIndex={-1}
            className={styles.word}
            aria-label={`Complete as ${word}`}
            onPointerDown={down(word)}
            onClick={click(word)}
            onMouseDown={(e) => e.preventDefault()}
          >
            {word}
          </button>
        ) : (
          <span key={i} className={styles.empty} aria-hidden="true" />
        ),
      )}
    </div>
  );
}
