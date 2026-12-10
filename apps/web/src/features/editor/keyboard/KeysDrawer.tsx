"use client";

import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { haptic } from "@/core/haptics";
import styles from "./KeysDrawer.module.css";

/** Pulled past this share of the keys' height, they stay down (or up) when let go. */
const SNAP_SHARE = 0.33;
/** A flick this fast (px/ms) decides on its own, however short. */
const FLICK_SPEED = 0.5;
/** Moving less than this is a tap on the handle, not a drag. */
const TAP_PX = 6;

/**
 * The status row, the action row (`bar`), then the suggestion strip and the keys. The status
 * row is the handle: a grip sits in its middle, between `start` and `end`. Pull it down and
 * it all follows the finger, then the keys tuck away so the code gets their room; the status
 * and action rows stay. Pull it up (or tap it) to bring the keys back. Tucked away, the keys
 * stay mounted, so they keep their layout (Abc / code).
 */
export function KeysDrawer({ open, onOpenChange, start, end, bar, children }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Left of the grip (cut short rather than running under it). */
  start?: ReactNode;
  /** Right of the grip. */
  end?: ReactNode;
  /** Always showing, between the status row and the keys. */
  bar?: ReactNode;
  children: ReactNode;
}) {
  const inner = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(0);                   // height with the keys showing
  const [closed, setClosed] = useState(0);               // height of the handle and the bar
  const [drag, setDrag] = useState<number | null>(null); // the drawer's height while pulled
  const gesture = useRef<{ y: number; height: number; lastY: number; lastT: number; speed: number } | null>(null);

  // The keys change height (suggestions fold in and out, Abc has other rows): keep up.
  useLayoutEffect(() => {
    const measure = () => {
      setFull(inner.current?.scrollHeight ?? 0);
      setClosed(top.current?.offsetHeight ?? 0);
    };
    measure();
    if (typeof ResizeObserver === "undefined" || !inner.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(inner.current);
    return () => observer.disconnect();
  }, []);

  const settle = (next: boolean) => {
    if (next !== open) haptic();
    onOpenChange(next);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const height = open ? full : closed;
    gesture.current = { y: e.clientY, height, lastY: e.clientY, lastT: e.timeStamp, speed: 0 };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g) return;
    const dt = e.timeStamp - g.lastT;
    if (dt > 0) g.speed = (e.clientY - g.lastY) / dt;    // + is downwards
    g.lastY = e.clientY;
    g.lastT = e.timeStamp;
    if (drag === null && Math.abs(e.clientY - g.y) < TAP_PX) return;
    setDrag(Math.min(full, Math.max(closed, g.height - (e.clientY - g.y))));
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const moved = e.clientY - g.y;
    setDrag(null);
    if (Math.abs(moved) < TAP_PX) {
      settle(!open);                                     // a tap toggles
      return;
    }
    if (Math.abs(g.speed) >= FLICK_SPEED) {
      settle(g.speed < 0);
      return;
    }
    const travel = Math.max(1, full - closed) * SNAP_SHARE;
    settle(open ? moved < travel : -moved >= travel);
  };
  const onPointerCancel = () => {
    gesture.current = null;
    setDrag(null);
  };

  // Before the first measure (and in tests) "auto" shows the keys at their own height.
  const height = drag ?? (open ? (full || undefined) : closed);

  return (
    <div className={styles.drawer} data-dragging={drag !== null} style={{ height }}>
      <div ref={inner} className={styles.inner}>
        <div ref={top} className={styles.top}>
          {/* The whole row is the handle; the grip in its middle shows it. */}
          <div
            className={styles.status}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onMouseDown={(e) => e.preventDefault()}     // keep focus and caret in the code
          >
            <span className={styles.start}>{start}</span>
            <button type="button" tabIndex={-1} className={styles.handle}
              aria-label={open ? "Hide keyboard" : "Show keyboard"}>
              <span className={styles.grip} />
            </button>
            <span className={styles.end}>{end}</span>
          </div>
          {bar}
        </div>
        {/* Tucked away: out of reach for taps and screen readers, but still mounted. */}
        <div className={styles.keys} inert={!open} aria-hidden={!open}>
          {children}
        </div>
      </div>
    </div>
  );
}
