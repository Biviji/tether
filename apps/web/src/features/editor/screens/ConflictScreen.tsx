"use client";

import { Fragment, useId, useMemo } from "react";
import { Button } from "@/components/Button";
import { FileIcon } from "@/components/FileIcon";
import { baseName } from "@/core/paths";
import { differing, findConflicts, type Conflict } from "../conflicts";
import styles from "./ConflictScreen.module.css";

export interface ConflictScreenProps {
  path: string;
  /** The open file's text, with the agent's conflict markers in it. */
  text: string;
  online: boolean;
  onKeep: (side: "phone" | "pc") => void;
  /** Back to the editor, where the marked lines can be picked one by one. */
  onCompare: () => void;
}

function Side({ conflicts, side }: { conflicts: Conflict[]; side: "phone" | "pc" }) {
  return (
    <div className={styles.code}>
      {conflicts.map((c, i) => {
        const lines = c[side];
        const marks = differing(lines, side === "phone" ? c.pc : c.phone);
        return (
          <Fragment key={i}>
            {i > 0 && <div className={styles.gap} aria-hidden="true">⋯</div>}
            {c.before.map((line, j) => <div key={`b${j}`} className={styles.line}>{line}</div>)}
            {lines.map((line, j) => (
              <div key={`c${j}`} className={styles.line} data-differs={marks[j] || undefined}>{line}</div>
            ))}
            {lines.length === 0 && <div className={`${styles.line} ${styles.removed}`}>(lines removed)</div>}
            {c.after.map((line, j) => <div key={`a${j}`} className={styles.line}>{line}</div>)}
          </Fragment>
        );
      })}
    </div>
  );
}

/**
 * Board: Conflict. The phone and the PC changed the same lines at once; the agent kept both
 * between markers. Shows the two versions side by side and keeps one of them everywhere.
 */
export function ConflictScreen({ path, text, online, onKeep, onCompare }: ConflictScreenProps) {
  const conflicts = useMemo(() => findConflicts(text), [text]);
  const count = conflicts.length;
  const titleId = useId();

  return (
    <section className={styles.screen} aria-labelledby={titleId}>
      <div className={styles.body}>
        <h1 id={titleId} className={styles.title}>
          <FileIcon path={path} />
          <span>{baseName(path)} changed on your PC</span>
        </h1>
        <p className={styles.text}>
          You edited this file on your phone while it was also edited on your PC. Pick which version to keep
          {count > 1 ? ` in all ${count} places.` : "."}
        </p>

        <div className={styles.card}>
          <div className={styles.cardHead}>
            <span className={styles.who}>Your phone</span>
            <span className={styles.what}>Your edits</span>
          </div>
          <Side conflicts={conflicts} side="phone" />
        </div>

        <div className={styles.card}>
          <div className={styles.cardHead}>
            <span className={styles.who}>Your PC</span>
            <span className={styles.what}>Newer on disk</span>
          </div>
          <Side conflicts={conflicts} side="pc" />
        </div>

        <p className={styles.hint}>Highlighted lines differ between the two versions.</p>
      </div>

      <div className={styles.actions}>
        <Button variant="primary" size="large" block onClick={onCompare}>Compare line by line</Button>
        <div className={styles.pair}>
          <Button block disabled={!online} onClick={() => onKeep("phone")}>Keep mine</Button>
          <Button block disabled={!online} onClick={() => onKeep("pc")}>Keep PC&apos;s</Button>
        </div>
      </div>
    </section>
  );
}
