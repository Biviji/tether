"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./Toast.module.css";
import { cx } from "./cx";

export type ToastTone = "neutral" | "ok" | "danger";

export interface ToastOptions {
  /** Short tag before the message, e.g. "Merged" or "Smart ⌫". */
  tag?: string;
  tone?: ToastTone;
  /** Milliseconds before it hides itself. */
  duration?: number;
}

interface ToastState extends ToastOptions {
  id: number;
  message: string;
}

export const TOAST_DURATION_MS = 2600;

/** One floating message (board: the hint above the keyboard on Main). */
export function Toast({ message, tag, tone = "neutral" }: { message: string } & ToastOptions) {
  return (
    <div className={cx(styles.toast, styles[tone])} role="status" aria-live="polite">
      {tag && <span className={styles.tag}>{tag}</span>}
      <span>{message}</span>
    </div>
  );
}

type Show = (message: string, options?: ToastOptions) => void;
const ToastContext = createContext<Show | null>(null);

/** Shows one toast at a time at the bottom of the screen; a new one replaces the old. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<ToastState | null>(null);
  const nextId = useRef(0);

  const show = useCallback<Show>((message, options = {}) => {
    nextId.current += 1;
    setCurrent({ id: nextId.current, message, ...options });
  }, []);

  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setCurrent(null), current.duration ?? TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [current]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className={styles.region}>{current && <Toast key={current.id} {...current} />}</div>
    </ToastContext.Provider>
  );
}

export function useToast(): Show {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast must be used inside <ToastProvider>");
  return show;
}
