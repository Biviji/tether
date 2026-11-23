"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { cx } from "@/components/cx";
import { haptic } from "@/core/haptics";
import { CODE_LAYOUT, INSET_ROWS, LETTERS_LAYOUT, type KeyAction, type KeySpec } from "./layouts";
import styles from "./Keyboard.module.css";

export const LONG_PRESS_MS = 400;
export const REPEAT_DELAY_MS = 400;
export const REPEAT_EVERY_MS = 60;
export const DRAG_STEP_PX = 12;                // finger travel per caret step on the space key
/** A click this soon after a touch on the keyboard is the browser's echo of that touch. */
export const GHOST_CLICK_MS = 700;

type Shift = "off" | "once" | "lock";
type EditAction = Exclude<KeyAction, "shift" | "letters" | "code" | "space">;

export interface KeyboardProps {
  onType: (text: string) => void;
  onAction: (action: EditAction) => void;
  /** Space-key drag: move the caret this many characters (negative = left). */
  onMoveCaret: (by: number) => void;
}

/**
 * The on-screen keyboard (boards Main and Letters). Every key acts on pointer down with
 * preventDefault, so the code area keeps its focus and caret; the phone's own keyboard
 * stays hidden because the code area has inputMode="none".
 */
export function Keyboard({ onType, onAction, onMoveCaret }: KeyboardProps) {
  const [layout, setLayout] = useState<"code" | "letters">("code");
  const [shift, setShift] = useState<Shift>("off");
  const lastShiftTap = useRef(0);
  /** When a pointer last went down on any key. Shared, because the echo click of a touch
   *  lands on whatever key is under the finger by then: after Abc that is Code. */
  const lastPointerAt = useRef(-Infinity);
  const pointer = {
    mark: () => {
      lastPointerAt.current = Date.now();
    },
    wasRecent: () => Date.now() - lastPointerAt.current < GHOST_CLICK_MS,
  };
  const root = useRef<HTMLDivElement>(null);
  const rows = layout === "code" ? CODE_LAYOUT : LETTERS_LAYOUT;

  // iOS Safari only leaves a touch alone (no zoom, scroll, focus change or pointercancel)
  // when touchstart is prevented, and React's touch listeners are passive, so add it here.
  // Pointer events still arrive. The old v0.1 keybar did the same.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const stopNative = (e: TouchEvent) => {
      if ((e.target as Element).closest("button")) e.preventDefault();
    };
    el.addEventListener("touchstart", stopNative, { passive: false });
    return () => el.removeEventListener("touchstart", stopNative);
  }, []);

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
      case "code":
        setShift("off");
        return setLayout("code");
      case "shift": {
        const now = Date.now();
        const double = now - lastShiftTap.current < 350;
        lastShiftTap.current = now;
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

  return (
    <div ref={root} className={styles.keyboard} role="group" aria-label={layout === "code" ? "Code keys" : "Letter keys"} data-layout={layout}>
      {rows.map((row, r) => (
        <div key={r} className={cx(styles.row, layout === "letters" && INSET_ROWS.has(r) && styles.inset)}>
          {row.map((key) => (
            <Key
              key={key.id}
              spec={key}
              shifted={shift !== "off"}
              shiftState={key.action === "shift" ? shift : undefined}
              onPress={press}
              onAlt={(text) => onType(text)}
              onDrag={key.action === "space" ? onMoveCaret : undefined}
              pointer={pointer}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function Key({ spec, shifted, shiftState, onPress, onAlt, onDrag, pointer }: {
  spec: KeySpec;
  shifted: boolean;
  shiftState?: Shift;
  onPress: (key: KeySpec) => void;
  onAlt: (text: string) => void;
  onDrag?: (by: number) => void;
  pointer: { mark: () => void; wasRecent: () => boolean };
}) {
  const gesture = useRef<{
    timers: Array<ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>>;
    longPressed: boolean;
    startX: number;
    stepped: number;
  } | null>(null);
  const [down, setDown] = useState(false);
  // Only keys with a long press or a drag have to wait for the finger to lift.
  const waits = Boolean(spec.alt || onDrag);

  const clearTimers = (g: typeof gesture.current) =>
    g?.timers.forEach((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  useEffect(() => () => clearTimers(gesture.current), []);

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();                                  // keep focus and caret in the code
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointer.mark();
    haptic();                                            // the tick of a real keyboard
    const g = { timers: [] as Array<ReturnType<typeof setTimeout>>, longPressed: false, startX: e.clientX, stepped: 0 };
    gesture.current = g;
    setDown(true);
    if (spec.repeat) {
      onPress(spec);
      g.timers.push(setTimeout(() => g.timers.push(setInterval(() => onPress(spec), REPEAT_EVERY_MS)), REPEAT_DELAY_MS));
    } else if (!waits) {
      onPress(spec);                                     // act at once: don't depend on pointerup
    } else if (spec.alt) {
      g.timers.push(setTimeout(() => {
        g.longPressed = true;
        haptic("firm");                                   // feel that the corner character was chosen
        onAlt(spec.alt!);
      }, LONG_PRESS_MS));
    }
  };

  /**
   * The press is over. iOS Safari often ends a touch on a button with pointercancel
   * instead of pointerup, so both finish the press the same way: a key that waited acts
   * now, unless its long press or drag already did something.
   */
  const finish = () => {
    const g = gesture.current;
    clearTimers(g);
    setDown(false);
    if (!g) return;
    gesture.current = null;
    if (!waits || g.longPressed) return;                // already acted
    if (onDrag && g.stepped !== 0) return;               // it was a drag, not a tap
    onPress(spec);
  };

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const g = gesture.current;
    if (!g || !onDrag) return;
    const steps = Math.trunc((e.clientX - g.startX) / DRAG_STEP_PX);
    if (steps !== g.stepped) {
      onDrag(steps - g.stepped);
      g.stepped = steps;
    }
  };

  /** Last resort, and the only path for keyboard or screen-reader activation. */
  const onClick = () => {
    if (pointer.wasRecent()) {
      if (gesture.current) finish();                     // the pointer never said it ended
      return;                                            // otherwise: an echo, already handled
    }
    onPress(spec);
  };

  const label = spec.text && shifted && /^[a-z]$/.test(spec.text) ? spec.text.toUpperCase() : spec.label;
  return (
    <button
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
      data-alt={spec.alt}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}            // Safari moves focus on mousedown
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
      {spec.alt && <span className={styles.alt} aria-hidden="true">{spec.alt}</span>}
    </button>
  );
}
