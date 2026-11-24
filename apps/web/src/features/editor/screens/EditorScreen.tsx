"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { EmptyState } from "@/components/EmptyState";
import { IconButton } from "@/components/IconButton";
import { Toast } from "@/components/Toast";
import { cx } from "@/components/cx";
import { baseName, dirName } from "@/core/paths";
import { useStore } from "@/core/store/createStore";
import { RenameIcon, TrashIcon } from "@/design/icons";
import {
  caretPosition, duplicateLine, indent, insert, INDENT, keepCaretVisible, moveCaret, outdent, redo,
  replaceRange, smartBackspace, smartEnter, straightenQuotes, typeChar, undo,
} from "../commands";
import { EditorToolbar, type ToolbarAction } from "../keyboard/EditorToolbar";
import { Keyboard, type KeyboardProps } from "../keyboard/Keyboard";
import { SuggestionBar } from "../keyboard/SuggestionBar";
import { completion, nextLetters, suggest, vocabulary, wordAt, type Vocabulary } from "../suggest";
import type { SyncStore } from "../store";
import styles from "./EditorScreen.module.css";

const HINT_MS = 1600;

export interface EditorScreenProps {
  sync: SyncStore;
  online: boolean;
  project: string | null;
  onRename: (path: string) => void;
  onDelete: (path: string) => void;
  onBrowse: () => void;
}

/**
 * Board: Main / Letters. The code area takes no input from the phone's own keyboard
 * (inputMode="none"): everything is typed on Tether's keyboard below it, which knows
 * about code. A hardware keyboard still works.
 */
export function EditorScreen({ sync, online, project, onRename, onDelete, onBrowse }: EditorScreenProps) {
  const { path, text, version, unsaved, loaded } = useStore(sync.store);
  const area = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState({ line: 1, column: 1 });
  const [hint, setHint] = useState<{ id: number; tag: string; text: string } | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  /** The names around the caret, worked out once per text and caret position. */
  const typing = useRef<{ text: string; caret: number; prefix: string; words: Vocabulary } | null>(null);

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

  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(null), HINT_MS);
    return () => clearTimeout(timer);
  }, [hint]);

  if (!path) {
    return (
      <EmptyState title="Nothing open" actions={<button className={styles.link} onClick={onBrowse}>Browse files</button>}>
        Open a file from Files to start editing.
      </EmptyState>
    );
  }

  const show = (tag: string, message: string) => setHint((h) => ({ id: (h?.id ?? 0) + 1, tag, text: message }));
  /** The word being typed and the names known in this file (none while text is selected). */
  const typingNow = () => {
    const el = area.current;
    if (!el || el.selectionStart !== el.selectionEnd) return null;
    const { value: text, selectionStart: caret } = el;
    if (typing.current?.caret !== caret || typing.current.text !== text) {
      const word = wordAt(text, caret);
      typing.current = { text, caret, prefix: word.prefix, words: vocabulary(text, path, word) };
    }
    return typing.current;
  };
  const updateCaret = () => {
    const el = area.current;
    if (!el) return;
    setCaret(caretPosition(el.value, el.selectionStart));
    const current = typingNow();
    setSuggestions(current ? suggest(current.prefix, current.words) : []);
  };
  const likelyNext = () => {
    const current = typingNow();
    return current ? nextLetters(current.prefix, current.words) : new Map<string, number>();
  };
  const onPick = (word: string) =>
    run((el) => {
      // Only what was typed before the caret: a name right after it ("ret|class") stays.
      const caret = el.selectionStart;
      const { start } = wordAt(el.value, caret);
      replaceRange(el, start, caret, completion(word, path, el.value.charAt(caret)));
    });
  /** Run a command on the code area; edits reach the store through its input event. */
  const run = (command: (el: HTMLTextAreaElement) => void) => {
    const el = area.current;
    if (!el || el.disabled) return;
    command(el);
    keepCaretVisible(el);
    updateCaret();
  };

  const onType: KeyboardProps["onType"] = (typed) => run((el) => (typed.length === 1 ? typeChar(el, typed) : insert(el, typed)));
  const onAction: KeyboardProps["onAction"] = (action) => {
    switch (action) {
      case "tab":
        return run(indent);
      case "outdent":
        return run(outdent);
      case "enter":
        return run(smartEnter);
      case "dup":
        return run(duplicateLine);
      case "backspace":
        return run((el) => {
          if (smartBackspace(el) === "indent") show("Smart ⌫", "Blank indent: back one level");
        });
      case "left":
      case "right":
      case "up":
      case "down":
        return run((el) => moveCaret(el, action));
    }
  };
  const onMoveCaret = (by: number) => run((el) => moveCaret(el, by < 0 ? "left" : "right", Math.abs(by)));
  const onToolbar = (action: ToolbarAction) => {
    if (action === "undo") return run(undo);
    if (action === "redo") return run(redo);
    sync.flushNow();
    show("Save", online ? "Sent to your PC" : "Saved here, sends when the PC is back");
  };

  // A hardware keyboard (or a desktop browser) types as usual, with the same smart keys.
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

      <div className={styles.codeWrap}>
        <textarea
          ref={area}
          className={styles.code}
          defaultValue={text}
          aria-label="File contents"
          inputMode="none"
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
        {hint && (
          <div className={styles.hint}>
            <Toast key={hint.id} tag={hint.tag} message={hint.text} />
          </div>
        )}
      </div>

      <div className={styles.status}>
        <span>Ln {caret.line}, Col {caret.column}</span>
        <span className={cx(unsaved && styles.pending)} role="status">{syncLabel}</span>
      </div>

      <EditorToolbar onAction={onToolbar} />
      <SuggestionBar words={suggestions} onPick={onPick} />
      <Keyboard onType={onType} onAction={onAction} onMoveCaret={onMoveCaret} likelyNext={likelyNext} />
    </section>
  );
}
