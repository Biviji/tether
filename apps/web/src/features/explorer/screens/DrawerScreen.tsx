"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Wordmark } from "@/components/Logo";
import { usePresence } from "@/components/usePresence";
import { useStore } from "@/core/store/createStore";
import { FileMenu, type FileAction } from "../components/FileMenu";
import { FileTree } from "../components/FileTree";
import { SearchField } from "../components/SearchField";
import type { ExplorerStore } from "../store";
import { treeRows } from "../tree";
import styles from "./DrawerScreen.module.css";

export interface DrawerScreenProps {
  explorer: ExplorerStore;
  open: boolean;
  /** The file open in the editor: revealed and highlighted when the drawer opens. */
  current: string | null;
  onClose: () => void;
  onOpen: (path: string) => void;
  onCreate: () => void;
  onCreateFolder: () => void;
  onAction: (action: FileAction, path: string) => void;
}

/**
 * Board: Drawer. The project tree slid over the editor from the left, so a file can be
 * opened without leaving it. Closes on a tap outside, on Escape, and once a file is picked.
 */
export function DrawerScreen({ explorer, open, current, onClose, onOpen, onCreate, onCreateFolder, onAction }: DrawerScreenProps) {
  const state = useStore(explorer.store);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const rows = useMemo(
    () => treeRows(state.files, state.open, state.query, state.folders),
    [state.files, state.open, state.query, state.folders],
  );

  // On open: unfold the folders around the open file, then bring its row into view.
  useEffect(() => {
    if (open && current) explorer.reveal(current);
  }, [open, current, explorer]);
  useEffect(() => {
    if (!open) return;
    const node = panel.current;
    node?.focus();
    node?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "center" });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !menuFor) close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, menuFor]);

  const { mounted, leaving, track } = usePresence(open);
  if (!mounted) return null;
  return (
    <div ref={track} className={styles.root} data-leaving={leaving || undefined} inert={leaving}>
      <div className={styles.scrim} data-testid="drawer-scrim" onClick={() => close.current()} />
      <div ref={panel} className={styles.panel} role="dialog" aria-modal="true" aria-label="Project files" tabIndex={-1}>
        <div className={styles.header}>
          <Wordmark />
        </div>
        <div className={styles.searchRow}>
          <SearchField className={styles.search} value={state.query} onChange={explorer.setQuery} />
        </div>
        <div className={styles.list}>
          {rows.length === 0 && state.status === "ready" ? (
            <p className={styles.empty}>{state.query.trim() ? "No matches" : "No files yet"}</p>
          ) : (
            <FileTree
              rows={rows}
              current={current}
              onOpen={(path) => {
                onClose();
                onOpen(path);
              }}
              onToggle={explorer.toggleFolder}
              onMenu={setMenuFor}
            />
          )}
        </div>
        <div className={styles.actions}>
          <Button block onClick={() => { onClose(); onCreate(); }}>New file</Button>
          <Button block onClick={() => { onClose(); onCreateFolder(); }}>New folder</Button>
        </div>
      </div>

      <FileMenu
        path={menuFor}
        root={state.root}
        onClose={() => setMenuFor(null)}
        onAction={(action, path) => {
          onClose();
          onAction(action, path);
        }}
      />
    </div>
  );
}
