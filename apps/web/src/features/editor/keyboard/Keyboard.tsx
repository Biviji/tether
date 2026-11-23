"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { cx } from "@/components/cx";
import { CODE_LAYOUT, INSET_ROWS, LETTERS_LAYOUT, type KeyAction, type KeySpec } from "./layouts";
import styles from "./Keyboard.module.css";

export const LONG_PRESS_MS = 400;
export const REPEAT_DELAY_MS = 400;
export const REPEAT_EVERY_MS = 60;
export const DRAG_STEP_PX = 12;                // finger travel per caret step on the space key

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
  const rows = layout === "code" ? CODE_LAYOUT : LETTERS_LAYOUT;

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
    <div className={styles.keyboard} role="group" aria-label={layout === "code" ? "Code keys" : "Letter keys"} data-layout={layout}>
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
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function Key({ spec, shifted, shiftState, onPress, onAlt, onDrag }: {
  spec: KeySpec;
  shifted: boolean;
  shiftState?: Shift;
  onPress: (key: KeySpec) => void;
  onAlt: (text: string) => void;
  onDrag?: (by: number) => void;
}) {
  const gesture = useRef<{
    timers: Array<ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>>;
    longPressed: boolean;
    startX: number;
    stepped: number;
  } | null>(null);
  const [down, setDown] = useState(false);

  const stop = () => {
    gesture.current?.timers.forEach((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
    setDown(false);
  };
  useEffect(() => () => gesture.current?.timers.forEach((t) => clearTimeout(t as ReturnType<typeof setTimeout>)), []);

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();                                  // keep focus and caret in the code
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const g = { timers: [] as Array<ReturnType<typeof setTimeout>>, longPressed: false, startX: e.clientX, stepped: 0 };
    gesture.current = g;
    setDown(true);
    if (spec.repeat) {
      onPress(spec);
      g.timers.push(setTimeout(() => g.timers.push(setInterval(() => onPress(spec), REPEAT_EVERY_MS)), REPEAT_DELAY_MS));
    } else if (spec.alt) {
      g.timers.push(setTimeout(() => {
        g.longPressed = true;
        onAlt(spec.alt!);
      }, LONG_PRESS_MS));
    }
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

  const onPointerUp = () => {
    const g = gesture.current;
    stop();
    if (!g) return;
    gesture.current = null;
    if (spec.repeat || g.longPressed) return;            // already acted
    if (onDrag && g.stepped !== 0) return;               // it was a drag, not a tap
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
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        stop();
        gesture.current = null;
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
      {spec.alt && <span className={styles.alt} aria-hidden="true">{spec.alt}</span>}
    </button>
  );
}
