"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { FileIcon } from "@/components/FileIcon";
import { IconButton } from "@/components/IconButton";
import { toast } from "@/components/Toast";
import { baseName, dirName } from "@/core/paths";
import { useStore } from "@/core/store/createStore";
import { ChevronDownIcon, ChevronLeftIcon, ChevronUpIcon } from "@/design/icons";
import type { Diff, DiffLine } from "../api";
import { emptyReason, showsStaged, splitRows } from "../changes";
import type { GitError, GitStore } from "../store";
import styles from "./DiffScreen.module.css";

export interface DiffScreenProps {
  git: GitStore;
  path: string;
  online: boolean;
  onClose: () => void;
}

type Mode = "unified" | "split";

const MARKS: Record<DiffLine["kind"], string> = { " ": "", "+": "+", "-": "−" };
const TONES: Record<DiffLine["kind"], string | undefined> = { " ": undefined, "+": styles.add, "-": styles.del };

function UnifiedLine({ line }: { line: DiffLine }) {
  return (
    <div className={`${styles.line} ${TONES[line.kind] ?? ""}`}>
      <span className={styles.number}>{line.new ?? line.old}</span>
      <span className={styles.sign} aria-hidden="true">{MARKS[line.kind]}</span>
      <span className={styles.code}>{line.text}</span>
    </div>
  );
}

function Side({ line, side }: { line: DiffLine | null; side: "old" | "new" }) {
  if (!line) return <div className={`${styles.line} ${styles.none}`}><span className={styles.number} /></div>;
  const changed = line.kind !== " ";
  return (
    <div className={`${styles.line} ${changed ? TONES[line.kind] : ""}`}>
      <span className={styles.number}>{side === "old" ? line.old : line.new}</span>
      <span className={styles.code}>{line.text}</span>
    </div>
  );
}

/** Board: Diff. One file's changes, unified or side by side, with hunk jumps and Stage file. */
export function DiffScreen({ git, path, online, onClose }: DiffScreenProps) {
  const change = useStore(git.store, (s) => s.status?.files.find((c) => c.path === path));
  const busy = useStore(git.store, (s) => s.busy);
  const staged = showsStaged(change);
  const [diff, setDiff] = useState<Diff | null>(null);
  const [error, setError] = useState<GitError | null>(null);
  const [mode, setMode] = useState<Mode>("unified");
  const [hunk, setHunk] = useState(0);
  const hunks = useRef<(HTMLElement | null)[]>([]);

  const load = useCallback(() => {
    let current = true;
    git.diff(path, staged).then(
      (d) => current && (setDiff(d), setError(null)),
      (e: GitError) => current && setError(e),
    );
    return () => {
      current = false;
    };
  }, [git, path, staged]);

  useEffect(load, [load]);        // again after staging: then the staged diff is the one to show

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const jump = (by: number) => {
    const count = diff?.hunks.length ?? 0;
    if (!count) return;
    const next = Math.min(count - 1, Math.max(0, hunk + by));
    setHunk(next);
    hunks.current[next]?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  const stage = () =>
    git.toggle(path).then(
      () => toast(staged ? `Unstaged ${baseName(path)}` : `Staged ${baseName(path)}`, { tone: "ok" }),
      (e: GitError) => toast(e.message, { tone: "danger" }),
    );

  const reason = diff && emptyReason(diff);
  const hunkCount = diff?.hunks.length ?? 0;

  return (
    <section className={styles.screen} aria-label={`Changes in ${baseName(path)}`}>
      <header className={styles.header}>
        <IconButton label="Back to changes" onClick={onClose}>
          <ChevronLeftIcon />
        </IconButton>
        <FileIcon path={path} />
        <div className={styles.title}>
          <div className={styles.name}>{baseName(path)}</div>
          <div className={styles.dir}>{dirName(path) || (staged ? "Staged" : "Not staged")}</div>
        </div>
        {diff && !reason && (
          <div className={styles.counts} aria-label={`${diff.added} added, ${diff.removed} removed`}>
            <span className={styles.added}>+{diff.added}</span>
            <span className={styles.removed}>−{diff.removed}</span>
          </div>
        )}
      </header>

      <div className={styles.segment} role="group" aria-label="Layout">
        {(["unified", "split"] as const).map((m) => (
          <button key={m} type="button" className={styles.seg} aria-pressed={mode === m} onClick={() => setMode(m)}>
            {m === "unified" ? "Unified" : "Split"}
          </button>
        ))}
      </div>

      <div className={styles.body}>
        {error ? (
          <p className={styles.note}>{error.message}</p>
        ) : !diff ? (
          <p className={styles.note} aria-live="polite">Loading the diff…</p>
        ) : reason ? (
          <p className={styles.note}>{reason}</p>
        ) : (
          <div className={styles.lines} data-mode={mode}>
            {diff.hunks.map((h, i) => (
              <Fragment key={i}>
                <div className={styles.hunk} ref={(node) => { hunks.current[i] = node; }}>{h.header}</div>
                {mode === "unified"
                  ? h.lines.map((line, j) => <UnifiedLine key={j} line={line} />)
                  : splitRows(h.lines).map((row, j) => (
                      <div key={j} className={styles.pairRow}>
                        <Side line={row.left} side="old" />
                        <Side line={row.right} side="new" />
                      </div>
                    ))}
              </Fragment>
            ))}
            {diff.truncated && <p className={styles.note}>The rest of this diff is too long to show on the phone.</p>}
          </div>
        )}
      </div>

      <div className={styles.actions}>
        <IconButton label="Previous change" disabled={hunkCount < 2 || hunk === 0} onClick={() => jump(-1)}>
          <ChevronUpIcon />
        </IconButton>
        <IconButton label="Next change" disabled={hunkCount < 2 || hunk >= hunkCount - 1} onClick={() => jump(1)}>
          <ChevronDownIcon />
        </IconButton>
        <Button
          variant={staged ? "glass" : "primary"}
          block
          className={styles.stage}
          disabled={!online || !change || busy !== null}
          onClick={stage}
        >
          {staged ? "Unstage file" : "Stage file"}
        </Button>
      </div>
    </section>
  );
}
