"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { normalizePath, validatePath } from "@/core/paths";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { Input } from "./Input";

export interface PathDialogProps {
  open: boolean;
  title: string;
  submitLabel: string;
  initial: string;
  /** Text range to select when it opens, e.g. the name without its extension. */
  select?: [number, number];
  /** Extra checks after the basic path rules; return a message or "". */
  validate?: (path: string) => string;
  onSubmit: (path: string) => void;
  onCancel: () => void;
}

/** Asks for a project-relative file path (New file, Rename). */
export function PathDialog({ open, title, submitLabel, initial, select, validate, onSubmit, onCancel }: PathDialogProps) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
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
    el.focus();
    const [start, end] = select ?? [el.value.length, el.value.length];
    el.setSelectionRange(start, end);
  }, [open, select]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const path = normalizePath(value);
    const problem = validatePath(path) || validate?.(path) || "";
    if (problem) {
      setError(problem);
      return;
    }
    onSubmit(path);
  }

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
        <div style={{ display: "flex", gap: "var(--space-5)", marginTop: "var(--space-9)" }}>
          <Button block onClick={onCancel}>Cancel</Button>
          <Button block variant="primary" type="submit">{submitLabel}</Button>
        </div>
      </form>
    </Dialog>
  );
}
