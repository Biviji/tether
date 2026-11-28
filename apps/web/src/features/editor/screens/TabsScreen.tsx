"use client";

import { Button } from "@/components/Button";
import { FileIcon } from "@/components/FileIcon";
import { cx } from "@/components/cx";
import { baseName } from "@/core/paths";
import { CloseIcon } from "@/design/icons";
import styles from "./TabsScreen.module.css";

const PREVIEW_LINES = 6;

export interface TabsScreenProps {
  paths: readonly string[];
  previews: Readonly<Record<string, string>>;
  current: string | null;
  /** The current file's live text and state. */
  currentText: string;
  unsaved: boolean;
  onSelect: (path: string) => void;
  onClose: (path: string) => void;
  /** Pick another file (board: "New tab"). */
  onNew: () => void;
  /** Back to the editor; absent when no file is open. */
  onDismiss?: () => void;
}

/** Board: Tabs. Every open file as a card with the start of its text. */
export function TabsScreen({ paths, previews, current, currentText, unsaved, onSelect, onClose, onNew, onDismiss }: TabsScreenProps) {
  return (
    <section className={styles.screen} aria-label="Open files">
      <div className={styles.header}>
        {onDismiss && (
          <button type="button" className={styles.dismiss} onClick={onDismiss} aria-label="Back to the editor">
            <CloseIcon />
          </button>
        )}
        <h1 className={cx(styles.title, !onDismiss && styles.titleAlone)}>Open files</h1>
        <span className={styles.badge}>{paths.length} open</span>
      </div>

      <ul className={styles.grid}>
        {paths.map((path) => {
          const on = path === current;
          const text = on ? currentText : previews[path];
          const name = baseName(path);
          return (
            <li key={path} className={cx(styles.card, on && styles.on)}>
              <div className={styles.cardHead}>
                <FileIcon path={path} size={16} />
                <button type="button" className={styles.name} title={path} onClick={() => onSelect(path)} aria-current={on || undefined}>
                  {name}
                </button>
                {on && unsaved && <i className={styles.unsaved} aria-label="not saved yet" />}
                <button type="button" className={styles.close} onClick={() => onClose(path)} aria-label={`Close ${name}`}>
                  <CloseIcon size={14} />
                </button>
              </div>
              {/* The whole preview opens the file too; the name button is what screen readers use. */}
              <pre className={styles.preview} onClick={() => onSelect(path)} aria-hidden="true">
                {text === undefined ? "" : text.split("\n", PREVIEW_LINES).join("\n")}
              </pre>
            </li>
          );
        })}
      </ul>

      <div className={styles.footer}>
        <Button size="large" block onClick={onNew}>New tab</Button>
      </div>
    </section>
  );
}
