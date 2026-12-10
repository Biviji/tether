"use client";

import { redo, undo } from "@codemirror/commands";
import { syntaxTree } from "@codemirror/language";
import type { EditorState, Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { IconButton } from "@/components/IconButton";
import { Toast } from "@/components/Toast";
import { cx } from "@/components/cx";
import { baseName, dirName } from "@/core/paths";
import { useStore } from "@/core/store/createStore";
import { ChevronLeftIcon, RenameIcon, TargetIcon, TrashIcon } from "@/design/icons";
import {
  caretPosition, complete, duplicateLine, indent, insert, moveCaret, outdent, restoreWord, run, smartBackspaceOf,
  smartEnter, typeChar, type Command,
} from "../commands";
import type { Checker } from "../check";
import { CodeEditor } from "../codemirror/CodeEditor";
import { markCorrected } from "../codemirror/corrected";
import { problemAtCaret } from "../codemirror/diagnostics";
import { TabStrip } from "../components/TabStrip";
import { EditorToolbar, type ToolbarAction } from "../keyboard/EditorToolbar";
import { Keyboard, type KeyboardProps } from "../keyboard/Keyboard";
import { KeysDrawer } from "../keyboard/KeysDrawer";
import { SuggestionBar, type Suggestion } from "../keyboard/SuggestionBar";
import { completion, correction, nextLetters, suggest, vocabulary, wordAt, type Vocabulary } from "../suggest";
import type { SyncStore } from "../store";
import type { TabsStore } from "../tabs";
import { TabsScreen } from "./TabsScreen";
import styles from "./EditorScreen.module.css";

const HINT_MS = 1600;
/** Keys that end a word, so autocorrect fixes it first (like space on a phone). */
const ENDS_WORD = /^[^A-Za-z0-9_$]$/;
/** Inside these, words are prose or data: autocorrect leaves them alone. */
const NOT_CODE = /Comment|String|Docstring/;

export interface EditorScreenProps {
  sync: SyncStore;
  tabs: TabsStore;
  online: boolean;
  project: string | null;
  onRename: (path: string) => void;
  onDelete: (path: string) => void;
  onBrowse: () => void;
  /** Show another open file. */
  onSwitch: (path: string) => void;
  onCloseTab: (path: string) => void;
  /** Open the file drawer with this file revealed (board Main: the target button). */
  onShowInTree: () => void;
  /** Run the open file on the PC (the toolbar's Run); null when it can't be run. */
  onRun?: (() => void) | null;
  /** The PC's syntax check for C and C++; null when the agent has none. */
  onCheck?: Checker | null;
}

/**
 * Board: Main / Letters. The code area (CodeMirror) takes no input from the phone's own
 * keyboard (inputmode="none"): everything is typed on Tether's keyboard below it, which
 * knows about code. A hardware keyboard still works.
 */
export function EditorScreen({
  sync, tabs, online, project, onRename, onDelete, onBrowse, onSwitch, onCloseTab, onShowInTree, onRun = null,
  onCheck = null,
}: EditorScreenProps) {
  const { path, text, version, unsaved, loaded, goto } = useStore(sync.store);
  const { paths: open, previews } = useStore(tabs.store);
  const [showAll, setShowAll] = useState(false);
  const view = useRef<EditorView | null>(null);
  const [caret, setCaret] = useState({ line: 1, column: 1 });
  const [problem, setProblem] = useState<ReturnType<typeof problemAtCaret>>(null);
  const [hint, setHint] = useState<{ id: number; tag: string; text: string } | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  /** What autocorrect would make of the word being typed, at its next space. */
  const [fix, setFix] = useState<{ typed: string; word: string } | null>(null);
  /** The word autocorrect just fixed, which the bar offers to change back until the next edit. */
  const [corrected, setCorrected] = useState<{ from: number; word: string; original: string; doc: Text } | null>(null);
  /** Tether's keys are showing; hidden, the code gets their room. */
  const [keyboard, setKeyboard] = useState(true);
  /** The names around the caret, worked out once per text and caret position. */
  const typing = useRef<{ text: string; caret: number; end: number; prefix: string; words: Vocabulary } | null>(null);

  // Asked to show a line (e.g. where a run failed): once the file's text is in.
  useEffect(() => {
    const editor = view.current;
    if (goto === null || !loaded || !editor) return;
    const doc = editor.state.doc;
    const at = doc.line(Math.min(Math.max(1, goto), doc.lines)).from;
    editor.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: "center" }) });
    sync.wentTo();
  }, [goto, loaded, version, sync]);

  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(null), HINT_MS);
    return () => clearTimeout(timer);
  }, [hint]);

  const overview = (dismiss?: () => void) => (
    <TabsScreen
      paths={open}
      previews={previews}
      current={path}
      currentText={text}
      unsaved={unsaved}
      onSelect={(next) => {
        setShowAll(false);
        if (next !== path) onSwitch(next);
      }}
      onClose={onCloseTab}
      onNew={() => {
        setShowAll(false);
        onBrowse();
      }}
      onDismiss={dismiss}
    />
  );

  if (!path) {
    if (open.length) return overview();
    return (
      <EmptyState title="Nothing open" actions={<button className={styles.link} onClick={onBrowse}>Browse files</button>}>
        Open a file from Files to start editing.
      </EmptyState>
    );
  }

  const show = (tag: string, message: string) => setHint((h) => ({ id: (h?.id ?? 0) + 1, tag, text: message }));

  /** The word being typed and the names known in this file (none while text is selected). */
  const typingIn = (state: EditorState) => {
    const sel = state.selection.main;
    if (!sel.empty) return null;
    const doc = state.doc.toString();
    if (typing.current?.caret !== sel.head || typing.current.text !== doc) {
      const word = wordAt(doc, sel.head);
      typing.current = { text: doc, caret: sel.head, end: word.end, prefix: word.prefix, words: vocabulary(doc, path, word) };
    }
    return typing.current;
  };
  const onCaret = (state: EditorState) => {
    setCaret(caretPosition(state));
    setProblem(problemAtCaret(state));
    const current = typingIn(state);
    setSuggestions(current ? suggest(current.prefix, current.words) : []);
    setFix(fixFor(state));
    setCorrected((c) => (c && c.doc === state.doc ? c : null));        // gone with the next edit
  };
  /** Autocorrect's fix for the word just typed: only at its end, and only in code. */
  const fixFor = (state: EditorState) => {
    const current = typingIn(state);
    if (!current || current.end !== current.caret || !current.prefix) return null;
    if (NOT_CODE.test(syntaxTree(state).resolveInner(current.caret, -1).name)) return null;
    const word = correction(current.prefix, current.words);
    return word ? { typed: current.prefix, word } : null;
  };
  const likelyNext = () => {
    const current = view.current && typingIn(view.current.state);
    return current ? nextLetters(current.prefix, current.words) : new Map<string, number>();
  };

  /** Apply a command from the on-screen keys; the editor reports the edit and the caret. */
  const apply = (command: Command) => {
    const editor = view.current;
    if (!editor || editor.state.readOnly) return;
    if (!editor.hasFocus) editor.focus();
    run(editor, command);
  };

  const onPick = (word: string) =>
    apply((state) => {
      // Only what was typed before the caret: a name right after it ("ret|class") stays.
      const head = state.selection.main.head;
      const doc = state.doc.toString();
      return complete(wordAt(doc, head).start, completion(word, path, doc.charAt(head)))(state);
    });
  /**
   * Type a key that ends a word, fixing the word first if autocorrect has a fix: the phone's
   * space. The fixed word is underlined and the bar offers the typed one back.
   */
  const endWord = (type: () => void) => {
    const editor = view.current;
    const found = editor && !editor.state.readOnly ? fixFor(editor.state) : null;
    if (!editor || !found) return type();
    const from = editor.state.selection.main.head - found.typed.length;
    apply(complete(from, found.word));
    type();
    editor.dispatch({ effects: markCorrected.of({ from, to: from + found.word.length }) });
    setCorrected({ from, word: found.word, original: found.typed, doc: editor.state.doc });
  };
  const onType: KeyboardProps["onType"] = (typed) => {
    const type = () => apply(typed.length === 1 ? typeChar(typed) : insert(typed));
    if (ENDS_WORD.test(typed)) endWord(type);
    else type();
  };
  const bar: Suggestion[] = corrected
    ? [{
        label: corrected.original, quoted: true, aria: `Change back to ${corrected.original}`,
        pick: () => apply(restoreWord(corrected.from, corrected.word, corrected.original)),
      }]
    : fix
      ? [
          { label: fix.typed, quoted: true, aria: `Keep ${fix.typed}`, pick: () => apply(typeChar(" ")) },
          { label: fix.word, tone: "fix", aria: `Complete as ${fix.word}`, pick: () => onPick(fix.word) },
          ...suggestions.filter((w) => w !== fix.word).slice(0, 1)
            .map((w): Suggestion => ({ label: w, aria: `Complete as ${w}`, pick: () => onPick(w) })),
        ]
      : suggestions.map((w, i): Suggestion => ({
          label: w, tone: i === 0 ? "best" : undefined, aria: `Complete as ${w}`, pick: () => onPick(w),
        }));
  const onAction: KeyboardProps["onAction"] = (action) => {
    switch (action) {
      case "tab":
        return apply(indent);
      case "outdent":
        return apply(outdent);
      case "enter":
        return endWord(() => apply(smartEnter));
      case "dup":
        return apply(duplicateLine);
      case "backspace":
        return apply((state) => {
          const { spec, kind } = smartBackspaceOf(state);
          if (kind === "indent") show("Smart ⌫", "Blank indent: back one level");
          return spec;
        });
      case "left":
      case "right":
      case "up":
      case "down":
        return apply(moveCaret(action));
    }
  };
  const onMoveCaret = (by: number) => apply(moveCaret(by < 0 ? "left" : "right", Math.abs(by)));
  const onToolbar = (action: ToolbarAction) => {
    const editor = view.current;
    if (action === "undo" || action === "redo") {
      if (editor) (action === "undo" ? undo : redo)(editor);
      return;
    }
    if (action === "run") {
      onRun?.();
      return;
    }
    sync.flushNow();
    show("Save", online ? "Sent to your PC" : "Saved here, sends when the PC is back");
  };

  const syncLabel = !loaded ? "opening…" : !unsaved ? "✓ on PC" : online ? "saving…" : "offline, will sync";
  const folder = dirName(path);

  return (
    <section className={styles.screen} aria-label={`Editing ${baseName(path)}`}>
      <div className={styles.pathRow}>
        <button type="button" className={styles.back} aria-label="Back to files" onClick={onBrowse}>
          <ChevronLeftIcon size={18} />
        </button>
        <div className={styles.crumbs} title={path}>
          {[project, ...(folder ? folder.split("/") : [])].filter(Boolean).join(" › ")}
          {(project || folder) && " › "}
          <span className={styles.name}>{baseName(path)}</span>
        </div>
        <IconButton label="Show file in tree" onClick={onShowInTree}>
          <TargetIcon />
        </IconButton>
        <IconButton label="Rename this file" onClick={() => onRename(path)}>
          <RenameIcon />
        </IconButton>
        <IconButton label="Delete this file" onClick={() => onDelete(path)}>
          <TrashIcon />
        </IconButton>
      </div>

      <TabStrip paths={open.includes(path) ? open : [...open, path]} current={path} unsaved={unsaved}
        onSelect={onSwitch} onClose={onCloseTab} onShowAll={() => setShowAll(true)} />

      {/* A tap in the code while the keys are hidden means "I want to type": bring them back. */}
      <div className={styles.codeWrap} onClick={keyboard ? undefined : () => setKeyboard(true)}>
        <CodeEditor
          className={styles.code}
          path={path}
          text={text}
          version={version}
          readOnly={!loaded}
          onEdit={(edited) => sync.edit(edited)}
          onCaret={onCaret}
          check={onCheck}
          viewRef={view}
        />
        {hint && (
          <div className={styles.hint}>
            <Toast key={hint.id} tag={hint.tag} message={hint.text} />
          </div>
        )}
      </div>

      <KeysDrawer
        open={keyboard}
        onOpenChange={setKeyboard}
        start={
          <>
            Ln {caret.line}, Col {caret.column}
            {problem && (
              <span className={cx(styles.problem, problem.severity === "error" ? styles.error : styles.warning)}>
                {" · "}{problem.message}
              </span>
            )}
          </>
        }
        end={<span className={cx(unsaved && styles.pending)} role="status">{syncLabel}</span>}
        bar={<EditorToolbar onAction={onToolbar} canRun={online && onRun !== null} />}
      >
        <SuggestionBar items={bar} />
        <Keyboard onType={onType} onAction={onAction} onMoveCaret={onMoveCaret} likelyNext={likelyNext} />
      </KeysDrawer>

      {/* Over the editor rather than instead of it, so its undo history survives a look at the tabs. */}
      {showAll && <div className={styles.overlay}>{overview(() => setShowAll(false))}</div>}
    </section>
  );
}
