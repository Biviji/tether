"use client";

import { useEffect, useId } from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { FileIcon } from "@/components/FileIcon";
import { toast } from "@/components/Toast";
import { baseName, dirName } from "@/core/paths";
import { useStore } from "@/core/store/createStore";
import { ChevronDownIcon, ChevronRightIcon } from "@/design/icons";
import type { GitStatus } from "../api";
import { markOf, stageState } from "../changes";
import { StageBox } from "../components/StageBox";
import { plural, pulledMessage } from "../feedback";
import type { GitError, GitStore } from "../store";
import styles from "./GitScreen.module.css";

export interface GitScreenProps {
  git: GitStore;
  /** Actions need the PC; reading the last status doesn't. */
  online: boolean;
  onOpenDiff: (path: string) => void;
  /** Commit: opens the Commit screen with what is staged. */
  onCommit: () => void;
  /** The branch name: opens the Branches sheet. */
  onBranches: () => void;
  /** Ahead / behind: opens History. */
  onHistory: () => void;
}

const showError = (error: GitError) => toast(error.message, { tone: "danger" });

/** "0 ahead · 0 behind", or what stands in for it without an upstream. */
function tracking(status: GitStatus): string {
  if (status.upstream) return `${status.ahead} ahead · ${status.behind} behind`;
  if (!status.remote) return "No remote";
  return status.ahead ? `${plural(status.ahead, "commit")} to push` : "Not pushed yet";
}

/** Board: Git. The project's changes with a staged checkbox each, the commit message, Push and Pull. */
export function GitScreen({ git, online, onOpenDiff, onCommit, onBranches, onHistory }: GitScreenProps) {
  const { status, load, error, busy, message, staging } = useStore(git.store);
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

  // As the boxes show it, taps the PC hasn't confirmed yet included.
  const staged = status.files.filter((c) => staging[c.path] ?? c.staged !== null).length;
  const canAct = online && busy === null;
  // With an upstream, git knows exactly what would go: nothing ahead means nothing to push.
  const nothingToPush = !!status.upstream && status.ahead === 0;

  // The Confirm sheet may ask first; a push that went through shows the Pushed card.
  const push = () => git.requestPush().catch(showError);
  const pull = () => git.pull().then((r) => toast(pulledMessage(r), { tone: "ok" }), showError);

  return (
    <section className={styles.screen} aria-label="Git" aria-busy={busy !== null}>
      <div className={styles.branch}>
        <button type="button" className={styles.link} aria-label={`Branch ${status.branch ?? "detached"}, switch branch`} onClick={onBranches}>
          Branch <span className={styles.name}>{status.branch ?? `detached at ${status.head ?? "?"}`}</span>
          <ChevronDownIcon size={14} />
        </button>
        <button type="button" className={styles.link} aria-label={`${tracking(status)}, show history`} onClick={onHistory}>
          {tracking(status)}
          <ChevronRightIcon size={14} />
        </button>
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
            const state = stageState(change, staging[change.path]);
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
                    <span className="visually-hidden">{mark.label}</span>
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
          disabled={!canAct || staged === 0}
          onClick={onCommit}
        >
          {staged ? `Commit ${plural(staged, "file")}` : "Commit"}
        </Button>
        <div className={styles.pair}>
          <Button block disabled={!canAct || !status.remote || nothingToPush} onClick={push}>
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
