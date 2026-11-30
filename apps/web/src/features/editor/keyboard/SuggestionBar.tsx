"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { haptic } from "@/core/haptics";
import { GHOST_CLICK_MS } from "./Keyboard";
import styles from "./SuggestionBar.module.css";

const SLOTS = 3;
/** How long the strip stays open after the last suggestion, so it doesn't fold between words. */
export const LINGER_MS = 1500;
const now = () => Date.now();

/**
 * The strip above the keys with up to three completions for the word being typed, best
 * on the left. Folded away while there's nothing to suggest; once open it stays a moment
 * after the last one, so the code doesn't jump between words. A pick acts on touch-down,
 * like the keys, keeping the caret in the code.
 */
export function SuggestionBar({ words, onPick }: { words: string[]; onPick: (word: string) => void }) {
  const root = useRef<HTMLDivElement>(null);
  /** The picked word is replaced under the finger; its echo click must not pick the next one. */
  const lastPointerAt = useRef(-Infinity);
  const has = words.length > 0;
  const [lingering, setLingering] = useState(false);
  const [hadWords, setHadWords] = useState(has);
  if (hadWords !== has) {                              // the suggestions just came or went
    setHadWords(has);
    setLingering(!has);
  }
  const open = has || lingering;

  useEffect(() => {
    if (!lingering) return;
    const timer = setTimeout(() => setLingering(false), LINGER_MS);
    return () => clearTimeout(timer);
  }, [lingering]);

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
    <div ref={root} className={styles.bar} role="toolbar" aria-label="Suggestions"
      data-open={open} aria-hidden={!open} inert={!open}>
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
