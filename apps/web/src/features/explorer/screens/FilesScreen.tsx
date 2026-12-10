"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { IconButton } from "@/components/IconButton";
import { CollapseIcon, ExpandIcon, NewFileIcon, NewFolderIcon, RefreshIcon } from "@/design/icons";
import { useStore } from "@/core/store/createStore";
import { FileMenu, type FileAction } from "../components/FileMenu";
import { FileTree } from "../components/FileTree";
import { SearchField } from "../components/SearchField";
import type { ExplorerStore } from "../store";
import { visibleRows } from "../tree";
import styles from "./FilesScreen.module.css";

export interface FilesScreenProps {
  explorer: ExplorerStore;
  /** The file open in the editor. */
  current: string | null;
  onOpen: (path: string) => void;
  onCreate: (inFolder?: string) => void;
  onCreateFolder: () => void;
  onAction: (action: FileAction, path: string) => void;
  /** Open the Search screen (the field is a button here; the drawer filters in place). */
  onSearch: () => void;
}

/** Board: Files. Search, a few tools, and the project tree. */
export function FilesScreen({ explorer, current, onOpen, onCreate, onCreateFolder, onAction, onSearch }: FilesScreenProps) {
  const state = useStore(explorer.store);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const anyOpen = state.open.size > 0;
  // The whole tree: searching here happens on the Search screen (the drawer's filter is its own).
  const rows = useMemo(() => visibleRows(state.files, state.open, state.folders), [state.files, state.open, state.folders]);

  return (
    <section className={styles.screen} aria-label="Files">
      <div className={styles.toolbar}>
        <SearchField onActivate={onSearch} />
        <IconButton label={anyOpen ? "Collapse all" : "Expand all"} onClick={explorer.toggleCollapse}>
          {anyOpen ? <CollapseIcon /> : <ExpandIcon />}
        </IconButton>
        <IconButton label="New folder" onClick={onCreateFolder}>
          <NewFolderIcon />
        </IconButton>
        <IconButton label="New file" onClick={() => onCreate()}>
          <NewFileIcon />
        </IconButton>
      </div>

      <div className={styles.summary}>
        <span>{state.root ?? "Project"}</span>
        <span className={styles.count}>
          {state.files.length} files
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
          <EmptyState title="No files yet">
            Create one with the New file button.
          </EmptyState>
        ) : (
          <FileTree rows={rows} current={current} onOpen={onOpen} onToggle={explorer.toggleFolder} onMenu={setMenuFor} />
        )}
      </div>

      <FileMenu path={menuFor} root={state.root} onClose={() => setMenuFor(null)} onAction={onAction} />
    </section>
  );
}
