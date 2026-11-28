import { useRef, type CSSProperties } from "react";
import { cx } from "@/components/cx";
import { FileIcon, FolderIcon } from "@/components/FileIcon";
import { IconButton } from "@/components/IconButton";
import { MoreIcon } from "@/design/icons";
import type { TreeRow } from "../tree";
import styles from "./FileTree.module.css";

const LONG_PRESS_MS = 500;

/** Lets the CSS start a row highlight after its indent guides. */
const depthStyle = (depth: number) => ({ "--depth": depth }) as CSSProperties;

export interface FileTreeProps {
  rows: TreeRow[];
  /** The file open in the editor, highlighted. */
  current?: string | null;
  onOpen: (path: string) => void;
  onToggle: (folder: string) => void;
  onMenu: (path: string) => void;
  /** Bump to flash the open file's row (after "show open file"). */
  flash?: number;
}

/** Board: Files. Indent guides, chevrons, typed icons; the open file is highlighted. */
export function FileTree({ rows, current, onOpen, onToggle, onMenu, flash = 0 }: FileTreeProps) {
  return (
    <ul className={styles.tree} role="tree" aria-label="Project files">
      {rows.map((row) =>
        row.kind === "dir" ? (
          <li
            key={`d:${row.path}`}
            role="treeitem"
            aria-expanded={row.open}
            aria-selected={false}
            aria-level={row.depth + 1}
            className={styles.item}
            style={depthStyle(row.depth)}
          >
            <button type="button" className={styles.row} onClick={() => onToggle(row.path)}>
              <Guides depth={row.depth} />
              <span className={styles.chevron} aria-hidden="true">{row.open ? "▾" : "▸"}</span>
              <FolderIcon open={row.open} className={styles.icon} />
              <span className={styles.name}>{row.name}</span>
            </button>
          </li>
        ) : (
          <FileRow
            // A new key replays the flash animation on the open file's row.
            key={`f:${row.path}:${row.path === current ? flash : 0}`}
            row={row}
            selected={row.path === current}
            flash={flash > 0 && row.path === current}
            onOpen={onOpen}
            onMenu={onMenu}
          />
        ),
      )}
    </ul>
  );
}

function FileRow({ row, selected, flash, onOpen, onMenu }: {
  row: Extract<TreeRow, { kind: "file" }>;
  selected: boolean;
  flash: boolean;
  onOpen: (path: string) => void;
  onMenu: (path: string) => void;
}) {
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; fired: boolean } | null>(null);

  const startPress = () => {
    const state = { fired: false, timer: setTimeout(() => {
      state.fired = true;
      onMenu(row.path);
    }, LONG_PRESS_MS) };
    press.current = state;
  };
  const endPress = () => {
    if (press.current) clearTimeout(press.current.timer);
  };

  return (
    <li
      role="treeitem"
      aria-level={row.depth + 1}
      aria-selected={selected}
      className={cx(styles.item, selected && styles.selected, flash && styles.flash)}
      style={depthStyle(row.depth)}
    >
      <button
        type="button"
        className={styles.row}
        onClick={() => {
          if (press.current?.fired) return;             // the long press already opened the menu
          onOpen(row.path);
        }}
        onPointerDown={startPress}
        onPointerUp={endPress}
        onPointerLeave={endPress}
        onPointerCancel={endPress}
        onContextMenu={(e) => {
          e.preventDefault();
          endPress();
          onMenu(row.path);
        }}
      >
        <Guides depth={row.depth} />
        <span className={styles.chevron} aria-hidden="true" />
        <FileIcon path={row.path} className={styles.icon} />
        <span className={styles.name}>{row.name}</span>
        {row.dir && <span className={styles.dir}>{row.dir}</span>}
      </button>
      <IconButton look="plain" label={`More for ${row.name}`} className={styles.more} onClick={() => onMenu(row.path)}>
        <MoreIcon size={18} />
      </IconButton>
    </li>
  );
}

function Guides({ depth }: { depth: number }) {
  return (
    <>
      {Array.from({ length: depth }, (_, i) => (
        <span key={i} className={styles.guide} aria-hidden="true" />
      ))}
    </>
  );
}

