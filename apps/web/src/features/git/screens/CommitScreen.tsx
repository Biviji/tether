"use client";

import { useEffect, useId } from "react";
import { Button } from "@/components/Button";
import { FileIcon } from "@/components/FileIcon";
import { IconButton } from "@/components/IconButton";
import { toast } from "@/components/Toast";
import { baseName } from "@/core/paths";
import { useStore } from "@/core/store/createStore";
import { ChevronLeftIcon } from "@/design/icons";
import { markOf } from "../changes";
import { StageBox } from "../components/StageBox";
import { committed, plural, pushedMessage } from "../feedback";
import { stagedFiles, type GitError, type GitStore } from "../store";
import styles from "./CommitScreen.module.css";

export interface CommitScreenProps {
  git: GitStore;
  online: boolean;
  onClose: () => void;
}

const showError = (e: GitError) => toast(e.message, { tone: "danger" });

/**
 * Board: Commit. What will be committed (tap a box to leave a file out), the message, and
 * Commit & push or Commit only. Push goes through the Confirm sheet like the Git tab's.
 */
export function CommitScreen({ git, online, onClose }: CommitScreenProps) {
  const status = useStore(git.store, (s) => s.status);
  const message = useStore(git.store, (s) => s.message);
  const busy = useStore(git.store, (s) => s.busy);
  const messageId = useId();
  const listId = useId();
  const staged = stagedFiles(status);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const ready = online && busy === null && staged.length > 0 && message.trim() !== "";
  const canPush = !!status?.remote && !!status.branch;

  const commit = async (thenPush: boolean) => {
    try {
      const done = await git.commit();
      onClose();
      if (!thenPush) {
        toast(committed(done), { tone: "ok" });
        return;
      }
      const pushed = await git.requestPush();         // null: the Confirm sheet is asking
      if (pushed) toast(pushedMessage(pushed), { tone: "ok" });
    } catch (e) {
      showError(e as GitError);
    }
  };

  return (
    <section className={styles.screen} aria-label="Commit changes">
      <header className={styles.header}>
        <IconButton label="Back to Git" look="plain" onClick={onClose}>
          <ChevronLeftIcon />
        </IconButton>
        <h1 className={styles.title}>Commit changes</h1>
      </header>

      <div className={styles.body}>
        <h2 className={styles.section} id={listId}>Staged · {plural(staged.length, "file")}</h2>
        {staged.length === 0 ? (
          <p className={styles.empty}>Nothing is staged. Go back and tick the files to commit.</p>
        ) : (
          <ul className={styles.list} aria-labelledby={listId}>
            {staged.map((change) => {
              const mark = markOf({ ...change, unstaged: null });     // what the commit will record
              return (
                <li key={change.path} className={styles.row}>
                  <StageBox
                    state={change.unstaged === null ? "on" : "mixed"}
                    label={`Leave out ${baseName(change.path)}`}
                    disabled={!online || busy !== null}
                    onToggle={() => void git.stage([change.path], false).catch(showError)}
                  />
                  <FileIcon path={change.path} />
                  <span className={styles.file} title={change.path}>{baseName(change.path)}</span>
                  <span className={styles.mark} data-tone={mark.tone} title={mark.label}>{mark.letter}</span>
                </li>
              );
            })}
          </ul>
        )}

        <label className={styles.section} htmlFor={messageId}>Message</label>
        <textarea
          id={messageId}
          className={styles.message}
          placeholder="Describe the change"
          value={message}
          onChange={(e) => git.setMessage(e.target.value)}
          autoCapitalize="sentences"
          enterKeyHint="done"
        />
        {status?.branch && (
          <p className={styles.where}>
            On branch <code>{status.branch}</code>
            {status.remote && <> → {status.remote}</>}
          </p>
        )}
      </div>

      <div className={styles.actions}>
        {canPush && (
          <Button variant="primary" size="large" block disabled={!ready} onClick={() => void commit(true)}>
            {busy === "commit" || busy === "push" ? "Working…" : "Commit & push"}
          </Button>
        )}
        <Button size="large" variant={canPush ? "glass" : "primary"} block disabled={!ready} onClick={() => void commit(false)}>
          Commit only
        </Button>
      </div>
    </section>
  );
}
