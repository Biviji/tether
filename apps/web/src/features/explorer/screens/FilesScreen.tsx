"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { IconButton } from "@/components/IconButton";
import { CollapseIcon, NewFileIcon, RefreshIcon, SearchIcon, TargetIcon } from "@/design/icons";
import { useStore } from "@/core/store/createStore";
import { FileMenu, type FileAction } from "../components/FileMenu";
import { FileTree } from "../components/FileTree";
import type { ExplorerStore } from "../store";
import { searchRows, visibleRows } from "../tree";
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
  const rows = useMemo(
    () => (state.query.trim() ? searchRows(state.files, state.query) : visibleRows(state.files, state.open)),
    [state.files, state.open, state.query],
  );

  return (
    <section className={styles.screen} aria-label="Files">
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <SearchIcon size={18} />
          <span className="visually-hidden">Search files</span>
          <input
            type="search"
            placeholder="Search files"
            value={state.query}
            onChange={(e) => explorer.setQuery(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
          />
        </label>
        <IconButton label="Show open file in tree" disabled={!current} onClick={() => current && explorer.reveal(current)}>
          <TargetIcon />
        </IconButton>
        <IconButton label="Collapse all" onClick={explorer.collapseAll}>
          <CollapseIcon />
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

      <div className={styles.list}>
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
          <FileTree rows={rows} current={current} onOpen={onOpen} onToggle={explorer.toggleFolder} onMenu={setMenuFor} />
        )}
      </div>

      <FileMenu path={menuFor} root={state.root} onClose={() => setMenuFor(null)} onAction={onAction} />
    </section>
  );
}
