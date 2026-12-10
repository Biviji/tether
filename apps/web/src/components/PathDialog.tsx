"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { extension, normalizePath, validatePath, withExtension } from "@/core/paths";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { FileIcon } from "./FileIcon";
import { Input } from "./Input";
import styles from "./PathDialog.module.css";

export interface PathDialogProps {
  open: boolean;
  title: string;
  submitLabel: string;
  initial: string;
  /** Text range to select when it opens, e.g. the name without its extension. */
  select?: [number, number];
  /** Extra checks after the basic path rules; return a message or "". */
  validate?: (path: string) => string;
  /** Asks for a folder instead of a file: a trailing "/" is fine. */
  folder?: boolean;
  /** Extensions offered as chips under the field (New file); a tap sets the file's extension. */
  types?: readonly string[];
  onSubmit: (path: string) => void;
  onCancel: () => void;
}

/** Asks for a project-relative file or folder path (New file, New folder, Rename). */
export function PathDialog({ open, title, submitLabel, initial, select, validate, folder, types, onSubmit, onCancel }: PathDialogProps) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const [lastOpen, setLastOpen] = useState(false);

  // Reset when it (re)opens, during render as React recommends for derived state.
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setValue(initial);
      setError("");
    }
  }

  useEffect(() => {
    if (!open) return;
    const el = input.current;
    if (!el) return;
    el.focus({ preventScroll: true });             // iOS would scroll the page to the sliding sheet
    const [start, end] = select ?? [el.value.length, el.value.length];
    el.setSelectionRange(start, end);
  }, [open, select]);

  // After a type chip changed the value, put the caret back at the end of the name.
  useLayoutEffect(() => {
    const el = input.current;
    if (caret.current === null || !el) return;
    el.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value]);

  function pickType(ext: string) {
    const [next, at] = withExtension(value, ext);
    caret.current = at;
    setValue(next);
    if (error) setError("");
    input.current?.focus();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    let path = normalizePath(value);
    let problem: string;
    if (folder) {
      path = path.replace(/\/+$/, "");             // "arrays/" names the folder too
      problem = path ? validatePath(path) : "Enter a folder name.";
    } else {
      problem = validatePath(path);
    }
    problem ||= validate?.(path) || "";
    if (problem) {
      setError(problem);
      return;
    }
    onSubmit(path);
  }

  const current = extension(value);
  return (
    <Dialog open={open} onClose={onCancel} title={title}>
      <form onSubmit={submit} noValidate>
        <Input
          ref={input}
          label="Path"
          mono
          value={value}
          error={error || undefined}
          enterKeyHint="done"
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError("");
          }}
        />
        {types && types.length > 0 && (
          <div className={styles.types} role="group" aria-label="File type">
            {types.map((ext) => (
              <button
                key={ext}
                type="button"
                className={styles.type}
                aria-pressed={current === ext}
                // Keep focus (and the phone keyboard) on the path field.
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickType(ext)}
              >
                <FileIcon path={`x.${ext}`} size={16} />
                .{ext}
              </button>
            ))}
          </div>
        )}
        <div style={{ display: "flex", gap: "var(--space-5)", marginTop: "var(--space-9)" }}>
          <Button block onClick={onCancel}>Cancel</Button>
          <Button block variant="primary" type="submit">{submitLabel}</Button>
        </div>
      </form>
    </Dialog>
  );
}
