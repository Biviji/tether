"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { lastInput } from "@/core/inputMode";
import styles from "./Dialog.module.css";
import { usePresence } from "./usePresence";

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Buttons along the bottom of the sheet. */
  actions?: ReactNode;
  /** Shown left of the title, e.g. the file's tile in the file menu. */
  leading?: ReactNode;
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * A bottom sheet over a dimmed screen (boards: .sheet, .dim, .grab).
 * Closes on Escape and on a tap outside; keeps keyboard focus inside while open
 * and gives it back to whatever had it before.
 */
export function Dialog({ open, onClose, title, description, children, actions, leading }: DialogProps) {
  const sheet = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const node = sheet.current;
    // Keyboard users land on the first item; after a tap (or when nothing was pressed, e.g. the
    // Install sheet opening by itself) the sheet takes the focus, so no item looks selected.
    const first = lastInput() === "key" ? node?.querySelector<HTMLElement>(FOCUSABLE) : null;
    (first ?? node)?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== "Tab" || !node) return;
      const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const [head, tail] = [items[0], items[items.length - 1]];
      if (document.activeElement === node) {          // opened by a tap: Tab starts at an end
        event.preventDefault();
        (event.shiftKey ? tail : head).focus();
      } else if (event.shiftKey && document.activeElement === head) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && document.activeElement === tail) {
        event.preventDefault();
        head.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [open]);

  const { mounted, leaving, track } = usePresence(open);
  if (!mounted) return null;
  return (
    <div ref={track} className={styles.root} data-leaving={leaving || undefined} inert={leaving}>
      <div className={styles.scrim} data-testid="dialog-scrim" onClick={() => close.current()} />
      <div
        ref={sheet}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
      >
        <div className={styles.grab} aria-hidden="true" />
        <div className={styles.header}>
          {leading}
          <div className={styles.heading}>
            <h2 id={titleId} className={styles.title}>{title}</h2>
            {description && <p id={descriptionId} className={styles.description}>{description}</p>}
          </div>
        </div>
        {children && <div className={styles.body}>{children}</div>}
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </div>
  );
}
