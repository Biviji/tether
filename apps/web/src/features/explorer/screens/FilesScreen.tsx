"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { IconButton } from "@/components/IconButton";
import { CollapseIcon, ExpandIcon, NewFileIcon, RefreshIcon, TargetIcon } from "@/design/icons";
import { useStore } from "@/core/store/createStore";
import { FileMenu, type FileAction } from "../components/FileMenu";
import { FileTree } from "../components/FileTree";
import { SearchField } from "../components/SearchField";
import type { ExplorerStore } from "../store";
import { treeRows } from "../tree";
import styles from "./FilesScreen.module.css";

export interface FilesScreenProps {
  explorer: ExplorerStore;
  /** The file open in the editor. */
  current: string | null;
  onOpen: (path: string) => void;
  onCreate: (inFolder?: string) => void;
  onAction: (action: FileAction, path: string) => void;
}

/** Board: Files. Search, a few tools, and the project tree. */
export function FilesScreen({ explorer, current, onOpen, onCreate, onAction }: FilesScreenProps) {
  const state = useStore(explorer.store);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  /** Which file "show open file" last flashed, and a counter that replays it. */
  const [flashed, setFlashed] = useState({ path: "", n: 0 });
  const flash = flashed.path === current ? flashed.n : 0;
  const list = useRef<HTMLDivElement>(null);
  const focused = state.undo?.kind === "focus" && state.undo.path === current;
  const anyOpen = state.open.size > 0;

  // After "show open file": bring its row to the middle of the list (it also flashes).
  useEffect(() => {
    if (!flash) return;
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [flash]);
  const rows = useMemo(
    () => treeRows(state.files, state.open, state.query),
    [state.files, state.open, state.query],
  );

  return (
    <section className={styles.screen} aria-label="Files">
      <div className={styles.toolbar}>
        <SearchField value={state.query} onChange={explorer.setQuery} />
        <IconButton
          label={focused ? "Unfold folders again" : "Show open file in tree"}
          aria-pressed={focused}
          disabled={!current}
          onClick={() => {
            if (current && explorer.focusFile(current)) setFlashed((f) => ({ path: current, n: f.n + 1 }));
          }}
        >
          <TargetIcon />
        </IconButton>
        <IconButton label={anyOpen ? "Collapse all" : "Expand all"} onClick={explorer.toggleCollapse}>
          {anyOpen ? <CollapseIcon /> : <ExpandIcon />}
        </IconButton>
        <IconButton label="New file" onClick={() => onCreate()}>
          <NewFileIcon />
        </IconButton>
      </div>

      <div className={styles.summary}>
        <span>{state.root ?? "Project"}</span>
        <span className={styles.count}>
          {state.query.trim() ? `${rows.length} found` : `${state.files.length} files`}
        </span>
      </div>

      <div ref={list} className={styles.list}>
        {state.status === "error" && state.files.length === 0 ? (
          <EmptyState
            title="Can't load your files"
            logo="error"
            actions={<Button icon={<RefreshIcon size={18} />} onClick={() => explorer.load()}>Try again</Button>}
          >
            {state.error}
          </EmptyState>
        ) : rows.length === 0 && state.status === "ready" ? (
          <EmptyState title={state.query.trim() ? "No matches" : "No files yet"}>
            {state.query.trim() ? "Try another part of the name or path." : "Create one with the New file button."}
          </EmptyState>
        ) : (
          <FileTree rows={rows} current={current} onOpen={onOpen} onToggle={explorer.toggleFolder} onMenu={setMenuFor} flash={flash} />
        )}
      </div>

      <FileMenu path={menuFor} root={state.root} onClose={() => setMenuFor(null)} onAction={onAction} />
    </section>
  );
}
