"use client";

import { useEffect, useId } from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { FileIcon } from "@/components/FileIcon";
import { toast } from "@/components/Toast";
import { baseName, dirName } from "@/core/paths";
import { useStore } from "@/core/store/createStore";
import type { GitStatus } from "../api";
import { markOf, stageState } from "../changes";
import { StageBox } from "../components/StageBox";
import { stagedFiles, type GitError, type GitStore } from "../store";
import styles from "./GitScreen.module.css";

export interface GitScreenProps {
  git: GitStore;
  /** Actions need the PC; reading the last status doesn't. */
  online: boolean;
  onOpenDiff: (path: string) => void;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const showError = (error: GitError) => toast(error.message, { tone: "danger" });

/** "0 ahead · 0 behind", or what stands in for it without an upstream. */
function tracking(status: GitStatus): string {
  if (status.upstream) return `${status.ahead} ahead · ${status.behind} behind`;
  if (!status.remote) return "No remote";
  return status.ahead ? `${plural(status.ahead, "commit")} to push` : "Not pushed yet";
}

/** Board: Git. The project's changes with a staged checkbox each, the commit message, Push and Pull. */
export function GitScreen({ git, online, onOpenDiff }: GitScreenProps) {
  const { status, load, error, busy, message } = useStore(git.store);
  const messageId = useId();

  useEffect(() => {
    void git.refresh();             // every time the view shows: edits since then are on disk
  }, [git]);

  if (!status) {
    if (load === "error" && error) {
      const notRepo = error.code === "not_a_repo";
      return (
        <EmptyState
          title={notRepo ? "Not a git repository" : "Can't load git"}
          logo={notRepo ? "idle" : "error"}
          actions={<Button onClick={() => void git.refresh()}>Try again</Button>}
        >
          {error.message}
        </EmptyState>
      );
    }
    return <EmptyState title="Reading the repository" logo="loading" />;
  }

  const staged = stagedFiles(status).length;
  const canAct = online && busy === null;

  const commit = () =>
    git.commit().then((c) => toast(`Committed ${c.short}`, { tone: "ok" }), showError);
  const push = () =>
    git.push().then(
      (r) => toast(r.commits ? `Pushed ${plural(r.commits, "commit")} to ${r.target}` : `${r.target} is up to date`, { tone: "ok" }),
      showError,
    );
  const pull = () =>
    git.pull().then(
      (r) => toast(r.commits ? `Pulled ${plural(r.commits, "commit")} from ${r.target}` : "Already up to date", { tone: "ok" }),
      showError,
    );

  return (
    <section className={styles.screen} aria-label="Git" aria-busy={busy !== null}>
      <div className={styles.branch}>
        <span>
          Branch <span className={styles.name}>{status.branch ?? `detached at ${status.head ?? "?"}`}</span>
        </span>
        <span>{tracking(status)}</span>
      </div>

      <div className={styles.heading}>
        <span id={`${messageId}-changes`}>Changes</span>
        <span className={styles.count}>{plural(status.files.length, "file")}</span>
      </div>

      {status.files.length === 0 ? (
        <p className={styles.clean}>Nothing to commit. Files you change show up here.</p>
      ) : (
        <ul className={styles.list} aria-labelledby={`${messageId}-changes`}>
          {status.files.map((change) => {
            const mark = markOf(change);
            const state = stageState(change);
            const name = baseName(change.path);
            return (
              <li key={change.path} className={styles.row}>
                <StageBox
                  state={state}
                  label={`${state === "on" ? "Unstage" : "Stage"} ${name}`}
                  disabled={!canAct}
                  onToggle={() => void git.toggle(change.path).catch(showError)}
                />
                <button type="button" className={styles.open} onClick={() => onOpenDiff(change.path)}>
                  <FileIcon path={change.path} />
                  <span className={styles.file}>{name}</span>
                  <span className={styles.dir}>{dirName(change.path)}</span>
                  <span className={styles.mark} data-tone={mark.tone} title={mark.label}>
                    <span aria-hidden="true">{mark.letter}</span>
                    <span className={styles.hidden}>{mark.label}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className={styles.compose}>
        <label className={styles.label} htmlFor={messageId}>Commit message</label>
        <textarea
          id={messageId}
          className={styles.message}
          placeholder="Describe the change"
          value={message}
          onChange={(e) => git.setMessage(e.target.value)}
          autoCapitalize="sentences"
          enterKeyHint="done"
        />
      </div>

      <div className={styles.actions}>
        <Button
          variant="primary"
          size="large"
          block
          disabled={!canAct || staged === 0 || message.trim() === ""}
          onClick={commit}
        >
          {busy === "commit" ? "Committing…" : staged ? `Commit ${plural(staged, "file")}` : "Commit"}
        </Button>
        <div className={styles.pair}>
          <Button block disabled={!canAct || !status.remote} onClick={push}>
            {busy === "push" ? "Pushing…" : "Push"}
          </Button>
          <Button block disabled={!canAct || !status.remote} onClick={pull}>
            {busy === "pull" ? "Pulling…" : "Pull"}
          </Button>
        </div>
      </div>
    </section>
  );
}
