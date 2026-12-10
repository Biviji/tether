"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { cx } from "@/components/cx";
import { haptic } from "@/core/haptics";
import { BOARD_NAMES, INSET_ROWS, LAYOUTS, type Board, type KeyAction, type KeySpec } from "./layouts";
import { MAX_BOOST, pickKey } from "./targeting";
import styles from "./Keyboard.module.css";

export const LONG_PRESS_MS = 400;
export const REPEAT_DELAY_MS = 400;
export const REPEAT_EVERY_MS = 60;
export const DRAG_STEP_PX = 12;                // finger travel per caret step on the space key
/** A click this soon after a touch on the keyboard is the browser's echo of that touch. */
export const GHOST_CLICK_MS = 700;

type Shift = "off" | "once" | "lock";
export type EditAction = Exclude<KeyAction, "shift" | Board | "space">;

export interface KeyboardProps {
  onType: (text: string) => void;
  onAction: (action: EditAction) => void;
  /** Space-key drag: move the caret this many characters (negative = left). */
  onMoveCaret: (by: number) => void;
  /** How likely each letter is to come next (0..1); those letter keys get a larger target. */
  likelyNext?: () => ReadonlyMap<string, number>;
}

interface Gesture {
  spec: KeySpec;
  pointerId: number;
  timers: Array<ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>>;
  longPressed: boolean;
  startX: number;
  stepped: number;
}

/** Wall-clock time, kept out of render (the React compiler flags Date.now in components). */
const now = () => Date.now();

/** Only keys with a long press or a drag have to wait for the finger to lift. */
const waits = (spec: KeySpec) => Boolean(spec.alt || spec.hold || spec.action === "space");

function clearTimers(g: Gesture | null) {
  g?.timers.forEach((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
}

/**
 * The on-screen keyboard, laid out like the iPhone's (./layouts). Every key acts on pointer down with
 * preventDefault, so the code area keeps its focus and caret; the phone's own keyboard
 * stays hidden because the code area has inputMode="none".
 *
 * The whole panel takes the touch, not the key under it: the touch goes to the nearest
 * key (gaps included), and likely next letters are a little easier to hit (./targeting).
 */
export function Keyboard({ onType, onAction, onMoveCaret, likelyNext }: KeyboardProps) {
  const [layout, setLayout] = useState<Board>("letters");
  const [shift, setShift] = useState<Shift>("off");
  const [downId, setDownId] = useState<string | null>(null);
  const lastShiftTap = useRef(0);
  /** When a pointer last went down on the keyboard. A click soon after is the browser's
   *  echo of that touch, landing on whatever key is under the finger by then (after Abc:
   *  Code), so it is ignored. */
  const lastPointerAt = useRef(-Infinity);
  const gesture = useRef<Gesture | null>(null);
  const keyEls = useRef(new Map<string, HTMLButtonElement>());
  const root = useRef<HTMLDivElement>(null);
  const rows = LAYOUTS[layout];
  const specs = new Map(rows.flat().map((k) => [k.id, k]));

  // iOS Safari only leaves a touch alone (no zoom, scroll, focus change or pointercancel)
  // when touchstart is prevented, and React's touch listeners are passive, so add it here.
  // Pointer events still arrive. The old v0.1 keybar did the same.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const stopNative = (e: TouchEvent) => e.preventDefault();
    el.addEventListener("touchstart", stopNative, { passive: false });
    return () => el.removeEventListener("touchstart", stopNative);
  }, []);

  useEffect(() => () => clearTimers(gesture.current), []);

  const type = (text: string) => {
    const upper = shift !== "off" && /^[a-z]$/.test(text);
    onType(upper ? text.toUpperCase() : text);
    if (upper && shift === "once") setShift("off");
  };

  const press = (key: KeySpec) => {
    if (key.text !== undefined) return type(key.text);
    switch (key.action) {
      case "letters":
        return setLayout("letters");
      case "numbers":
      case "symbols":
        setShift("off");
        return setLayout(key.action);
      case "shift": {
        const at = now();
        const double = at - lastShiftTap.current < 350;
        lastShiftTap.current = at;
        return setShift(double ? "lock" : shift === "off" ? "once" : "off");
      }
      case "space":
        return onType(" ");
      case undefined:
        return;
      default:
        return onAction(key.action);
    }
  };

  /** The key a touch at (x, y) meant. Without a layout (tests) it's the key under the finger. */
  const resolve = (x: number, y: number, target: EventTarget | null): KeySpec | undefined => {
    const odds = layout === "letters" ? likelyNext?.() : undefined;
    const keys = [...keyEls.current].flatMap(([id, el]) => {
      const spec = specs.get(id);
      if (!spec || !el.isConnected) return [];
      const boost = spec.text && odds ? (odds.get(spec.text) ?? 0) * MAX_BOOST : 0;
      return [{ key: spec, box: el.getBoundingClientRect(), boost }];
    });
    const picked = pickKey(x, y, keys);
    if (picked) return picked;
    const id = target instanceof Element ? target.closest("[data-key]")?.getAttribute("data-key") : null;
    return id ? specs.get(id) : undefined;
  };

  /**
   * The press is over. iOS Safari often ends a touch with pointercancel instead of
   * pointerup, so both finish the press the same way: a key that waited acts now, unless
   * its long press or drag already did something.
   */
  const finish = (pointerId?: number) => {
    const g = gesture.current;
    if (g && pointerId !== undefined && pointerId !== g.pointerId) return;   // another finger lifted
    clearTimers(g);
    setDownId(null);
    if (!g) return;
    gesture.current = null;
    if (!waits(g.spec) || g.longPressed) return;                // already acted
    if (g.spec.action === "space" && g.stepped !== 0) return;   // it was a drag, not a tap
    press(g.spec);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();                                  // keep focus and caret in the code
    lastPointerAt.current = now();
    if (gesture.current) finish();                       // a second finger: end the first press
    const spec = resolve(e.clientX, e.clientY, e.target);
    if (!spec) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    haptic();                                            // the tick of a real keyboard
    const g: Gesture = { spec, pointerId: e.pointerId, timers: [], longPressed: false, startX: e.clientX, stepped: 0 };
    gesture.current = g;
    setDownId(spec.id);
    if (spec.repeat) {
      press(spec);
      g.timers.push(setTimeout(() => g.timers.push(setInterval(() => press(spec), REPEAT_EVERY_MS)), REPEAT_DELAY_MS));
    } else if (!waits(spec)) {
      press(spec);                                       // act at once: don't depend on pointerup
    } else if (spec.alt || spec.hold) {
      g.timers.push(setTimeout(() => {
        g.longPressed = true;
        haptic("firm");                                   // feel that the corner character was chosen
        if (spec.hold) onAction(spec.hold as EditAction);
        else onType(spec.alt!);
      }, LONG_PRESS_MS));
    }
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId || g.spec.action !== "space") return;
    const steps = Math.trunc((e.clientX - g.startX) / DRAG_STEP_PX);
    if (steps !== g.stepped) {
      onMoveCaret(steps - g.stepped);
      g.stepped = steps;
    }
  };

  /** Last resort, and the only path for keyboard or screen-reader activation. */
  const onClick = (spec: KeySpec) => {
    if (now() - lastPointerAt.current < GHOST_CLICK_MS) {
      if (gesture.current) finish();                     // the pointer never said it ended
      return;                                            // otherwise: an echo, already handled
    }
    press(spec);
  };

  return (
    <div
      ref={root}
      className={styles.keyboard}
      role="group"
      aria-label={BOARD_NAMES[layout]}
      data-layout={layout}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finish(e.pointerId)}
      onPointerCancel={(e) => finish(e.pointerId)}
      onMouseDown={(e) => e.preventDefault()}            // Safari moves focus on mousedown
      onContextMenu={(e) => e.preventDefault()}
    >
      {rows.map((row, r) => (
        <div key={r} className={cx(styles.row, INSET_ROWS[layout]?.has(r) && styles.inset)}>
          {row.map((key) => (
            <Key
              key={key.id}
              spec={key}
              shifted={shift !== "off"}
              shiftState={key.action === "shift" ? shift : undefined}
              down={downId === key.id}
              onClick={onClick}
              register={(el) => {
                if (el) keyEls.current.set(key.id, el);
                else keyEls.current.delete(key.id);
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function Key({ spec, shifted, shiftState, down, onClick, register }: {
  spec: KeySpec;
  shifted: boolean;
  shiftState?: Shift;
  down: boolean;
  onClick: (spec: KeySpec) => void;
  register: (el: HTMLButtonElement | null) => void;
}) {
  const corner = spec.alt ?? spec.holdLabel;
  const label = spec.text && shifted && /^[a-z]$/.test(spec.text) ? spec.text.toUpperCase() : spec.label;
  return (
    <button
      ref={register}
      type="button"
      tabIndex={-1}
      className={cx(
        styles.key,
        spec.word && styles.word,
        spec.hot && styles.hot,
        spec.action && ["left", "right", "up", "down"].includes(spec.action) && styles.arrow,
        spec.action === "space" && styles.space,
        down && styles.down,
        shiftState && shiftState !== "off" && styles.shiftOn,
      )}
      style={spec.flex ? { flex: spec.flex } : undefined}
      aria-label={spec.aria ?? label}
      aria-pressed={shiftState ? shiftState !== "off" : undefined}
      data-key={spec.id}
      data-alt={spec.alt}
      onClick={() => onClick(spec)}
    >
      {label}
      {corner && <span className={styles.alt} aria-hidden="true">{corner}</span>}
    </button>
  );
}
