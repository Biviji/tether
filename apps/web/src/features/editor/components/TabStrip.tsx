"use client";

import { useEffect, useRef } from "react";
import { FileIcon } from "@/components/FileIcon";
import { cx } from "@/components/cx";
import { baseName } from "@/core/paths";
import { CloseIcon } from "@/design/icons";
import styles from "./TabStrip.module.css";

export interface TabStripProps {
  paths: readonly string[];
  current: string;
  /** The current file has edits the PC hasn't saved yet. */
  unsaved: boolean;
  onSelect: (path: string) => void;
  /** The small cross on a tab. */
  onClose: (path: string) => void;
  /** Show every open file (board: Tabs). */
  onShowAll: () => void;
}

/** Board: Main, the row of open files under the path. */
export function TabStrip({ paths, current, unsaved, onSelect, onClose, onShowAll }: TabStripProps) {
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tab = strip.current?.querySelector<HTMLElement>("[aria-selected='true']");
    tab?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [current]);

  return (
    <div className={styles.row}>
      <div ref={strip} className={styles.strip} role="tablist" aria-label="Open files">
        {paths.map((path) => {
          const on = path === current;
          return (
            <div key={path} role="presentation" className={cx(styles.item, on && styles.on)}>
              <button
                type="button"
                role="tab"
                aria-selected={on}
                className={styles.tab}
                onClick={() => (on ? onShowAll() : onSelect(path))}
              >
                <span className={styles.icon}>
                  <FileIcon path={path} size={18} />
                  {on && unsaved && <i className={styles.unsaved} aria-label="not saved yet" />}
                </span>
                {baseName(path)}
              </button>
              <button
                type="button"
                className={styles.close}
                aria-label={`Close tab ${baseName(path)}`}
                onClick={() => onClose(path)}
              >
                <CloseIcon size={12} />
              </button>
            </div>
          );
        })}
      </div>
      <button type="button" className={styles.count} onClick={onShowAll} aria-label={`All open files (${paths.length})`}>
        {paths.length}
      </button>
    </div>
  );
}
