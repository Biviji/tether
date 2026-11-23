"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { EmptyState } from "@/components/EmptyState";
import { IconButton } from "@/components/IconButton";
import { cx } from "@/components/cx";
import { baseName, dirName } from "@/core/paths";
import { useStore } from "@/core/store/createStore";
import { RenameIcon, TrashIcon } from "@/design/icons";
import { caretPosition, INDENT, insert, outdent, smartEnter, straightenQuotes, undo } from "../commands";
import type { SyncStore } from "../store";
import styles from "./EditorScreen.module.css";

/** The old keybar's keys; the Main and Letters keyboards arrive with CodeMirror in step 1.4. */
const KEYS: Array<{ key: string; label?: string; aria?: string; wide?: boolean }> = [
  { key: "tab", label: "Tab", aria: "Indent", wide: true },
  { key: "outdent", label: "S-Tab", aria: "Outdent", wide: true },
  ..."()[]{}:;=\"'#_<>".split("").map((key) => ({ key })),
  { key: "undo", label: "Undo", wide: true },
];

export interface EditorScreenProps {
  sync: SyncStore;
  online: boolean;
  project: string | null;
  onRename: (path: string) => void;
  onDelete: (path: string) => void;
  onBrowse: () => void;
}

/** Board: Main (path row, code area, key row). */
export function EditorScreen({ sync, online, project, onRename, onDelete, onBrowse }: EditorScreenProps) {
  const { path, text, version, unsaved, loaded } = useStore(sync.store);
  const area = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState({ line: 1, column: 1 });

  // Text replaced from outside (opened, a PC edit): redraw, keeping the caret and scroll.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el || el.value === text) return;
    const { selectionStart, selectionEnd, scrollTop } = el;
    el.value = text;
    el.setSelectionRange(Math.min(selectionStart, text.length), Math.min(selectionEnd, text.length));
    el.scrollTop = scrollTop;
    // Only on replacements; local typing already put this text in the textarea.
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!path) {
    return (
      <EmptyState title="Nothing open" actions={<button className={styles.link} onClick={onBrowse}>Browse files</button>}>
        Open a file from Files to start editing.
      </EmptyState>
    );
  }

  const updateCaret = () => {
    const el = area.current;
    if (el) setCaret(caretPosition(el.value, el.selectionStart));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    const el = event.currentTarget;
    if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      smartEnter(el);
    } else if (event.key === "Tab") {
      event.preventDefault();
      if (event.shiftKey) outdent(el);
      else insert(el, INDENT);
    }
  };

  // Pointer down + preventDefault keeps the phone keyboard open and the focus in the code.
  const onKey = (key: string) => (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const el = area.current;
    if (!el) return;
    if (key === "tab") insert(el, INDENT);
    else if (key === "outdent") outdent(el);
    else if (key === "undo") undo(el);
    else insert(el, key);
  };

  const syncLabel = !loaded ? "opening…" : !unsaved ? "✓ on PC" : online ? "saving…" : "offline, will sync";
  const folder = dirName(path);

  return (
    <section className={styles.screen} aria-label={`Editing ${baseName(path)}`}>
      <div className={styles.pathRow}>
        <div className={styles.crumbs} title={path}>
          {[project, ...(folder ? folder.split("/") : [])].filter(Boolean).join(" › ")}
          {(project || folder) && " › "}
          <span className={styles.name}>{baseName(path)}</span>
        </div>
        <IconButton label="Rename this file" onClick={() => onRename(path)}>
          <RenameIcon />
        </IconButton>
        <IconButton label="Delete this file" onClick={() => onDelete(path)}>
          <TrashIcon />
        </IconButton>
      </div>

      <textarea
        ref={area}
        className={styles.code}
        defaultValue={text}
        aria-label="File contents"
        wrap="off"
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        disabled={!loaded}
        onKeyDown={onKeyDown}
        onInput={(e) => {
          straightenQuotes(e.currentTarget, path);
          sync.edit(e.currentTarget.value);
          updateCaret();
        }}
        onSelect={updateCaret}
      />

      <div className={styles.status}>
        <span>Ln {caret.line}, Col {caret.column}</span>
        <span className={cx(unsaved && styles.pending)} role="status">{syncLabel}</span>
      </div>

      <div className={styles.keys} role="toolbar" aria-label="Code keys">
        {KEYS.map(({ key, label, aria, wide }) => (
          <button
            key={key}
            type="button"
            tabIndex={-1}
            className={cx(styles.key, wide && styles.keyWide)}
            aria-label={aria ?? label ?? key}
            onPointerDown={onKey(key)}
          >
            {label ?? key}
          </button>
        ))}
      </div>
    </section>
  );
}
