"use client";

import { useCallback, useLayoutEffect, useState } from "react";

type Phase = "shown" | "leaving" | "gone";

/** Longest a leaving animation may hold an element on screen, in case none ever ends. */
const LEAVE_LIMIT_MS = 700;

/**
 * Keeps something on screen while it animates out. `show` going false turns `leaving` on for
 * as long as the CSS animations under `ref` run (what the `[data-leaving]` rules start), then
 * `mounted` goes false. With nothing to wait for (reduced motion, or a test without CSS) it
 * goes at once, like before. Infinite animations, a spinner say, aren't waited for.
 */
export function usePresence(show: boolean) {
  const [phase, setPhase] = useState<Phase>(show ? "shown" : "gone");
  const [node, setNode] = useState<Element | null>(null);

  // Adjusting state while rendering (React's pattern for "state derived from a prop").
  if (show && phase !== "shown") setPhase("shown");
  if (!show && phase === "shown") setPhase("leaving");

  useLayoutEffect(() => {
    if (phase !== "leaving") return;
    // getAnimations brings styles up to date first, so the leaving animations are there.
    const running = (node?.getAnimations?.({ subtree: true }) ?? []).filter(
      (animation) => animation.effect?.getTiming().iterations !== Infinity,
    );
    if (running.length === 0) {
      // Read from the DOM before paint, so nothing flickers: the case layout effects are for.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPhase("gone");
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      setPhase("gone");
    };
    const limit = setTimeout(finish, LEAVE_LIMIT_MS);
    Promise.all(running.map((animation) => animation.finished)).then(finish, finish);
    return () => {
      done = true;
      clearTimeout(limit);
    };
  }, [phase, node]);

  const track = useCallback((element: Element | null) => setNode(element), []);
  return { mounted: phase !== "gone", leaving: phase === "leaving", track };
}
