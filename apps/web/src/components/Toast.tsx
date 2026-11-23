"use client";

import { useEffect, type ReactNode } from "react";
import { createStore, useStore } from "@/core/store/createStore";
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

const toasts = createStore<{ current: ToastState | null }>({ current: null });
let nextId = 0;

/**
 * Show a message at the bottom of the screen; a new one replaces the old. Callable from
 * anywhere (flows in app/ run outside React), shown by <ToastProvider>.
 */
export function toast(message: string, options: ToastOptions = {}): void {
  nextId += 1;
  toasts.set({ current: { id: nextId, message, ...options } });
}

/** One floating message (board: the hint above the keyboard on Main). */
export function Toast({ message, tag, tone = "neutral" }: { message: string } & ToastOptions) {
  return (
    <div className={cx(styles.toast, styles[tone])} role="status" aria-live="polite">
      {tag && <span className={styles.tag}>{tag}</span>}
      <span>{message}</span>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const current = useStore(toasts, (s) => s.current);

  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => {
      if (toasts.get().current?.id === current.id) toasts.set({ current: null });
    }, current.duration ?? TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [current]);

  return (
    <>
      {children}
      <div className={styles.region}>{current && <Toast key={current.id} {...current} />}</div>
    </>
  );
}

/** For components: the same as calling toast(). */
export function useToast(): typeof toast {
  return toast;
}
