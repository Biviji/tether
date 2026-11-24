"use client";

import { Compartment, EditorState, Transaction, type ChangeSpec } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { fromPC } from "../commands";
import { editorExtensions, readOnly } from "./setup";

export interface CodeEditorProps {
  /** A new path starts a new editor state: its own text, language and undo history. */
  path: string | null;
  text: string;
  /** Bumped by the store when the text was replaced from outside (opened, edited on the PC). */
  version: number;
  readOnly: boolean;
  /** Typed here (not text from the PC). */
  onEdit: (text: string) => void;
  /** The caret moved or the text changed. */
  onCaret: (state: EditorState) => void;
  /** The editor, for the keyboard's commands. */
  viewRef: RefObject<EditorView | null>;
  className?: string;
}

/** The smallest change that turns `from` into `to`: keeps the caret and scroll where they are. */
export function diff(from: string, to: string): ChangeSpec | null {
  if (from === to) return null;
  let start = 0;
  const max = Math.min(from.length, to.length);
  while (start < max && from.charCodeAt(start) === to.charCodeAt(start)) start++;
  let end = 0;
  while (end < max - start && from.charCodeAt(from.length - 1 - end) === to.charCodeAt(to.length - 1 - end)) end++;
  return { from: start, to: from.length - end, insert: to.slice(start, to.length - end) };
}

/** Board: Main's code area, as a CodeMirror 6 editor. */
export function CodeEditor({ path, text, version, readOnly: locked, onEdit, onCaret, viewRef, className }: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const lock = useRef(new Compartment());
  // The latest callbacks, for the listener the editor was created with.
  const handlers = useRef({ onEdit, onCaret });
  useLayoutEffect(() => {
    handlers.current = { onEdit, onCaret };
  });

  const stateFor = (doc: string, isLocked: boolean) =>
    EditorState.create({
      doc,
      extensions: editorExtensions(
        path,
        lock.current.of(readOnly(isLocked)),
        EditorView.updateListener.of((update) => {
          const typed = update.docChanged && update.transactions.some((tr) => tr.docChanged && !tr.annotation(fromPC));
          if (typed) handlers.current.onEdit(update.state.doc.toString());
          if (update.docChanged || update.selectionSet) handlers.current.onCaret(update.state);
        }),
      ),
    });

  // One editor for the screen's lifetime.
  useEffect(() => {
    const view = new EditorView({ parent: host.current!, state: stateFor(text, locked) });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Created once; the effects below keep it up to date.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Another file: a fresh state.
  const shownPath = useRef(path);
  useEffect(() => {
    const view = viewRef.current;
    if (!view || shownPath.current === path) return;
    shownPath.current = path;
    view.setState(stateFor(text, locked));
    handlers.current.onCaret(view.state);
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps

  // Text replaced from outside: apply the difference, outside the undo history.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const changes = diff(view.state.doc.toString(), text);
    if (!changes) return;
    view.dispatch({ changes, annotations: [fromPC.of(true), Transaction.addToHistory.of(false)] });
    // Only on replacements; typing here already put this text in the editor.
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    viewRef.current?.dispatch({ effects: lock.current.reconfigure(readOnly(locked)) });
  }, [locked, viewRef]);

  return <div ref={host} className={className} />;
}
