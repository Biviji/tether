"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { Dialog } from "@/components/Dialog";
import { Tile } from "@/components/Tile";
import { toast } from "@/components/Toast";
import { Toggle } from "@/components/Toggle";
import { useStore } from "@/core/store/createStore";
import { ArrowUpIcon, WarningIcon } from "@/design/icons";
import { plural, pushedMessage } from "../feedback";
import type { GitError, GitStore } from "../store";
import styles from "./ConfirmPushSheet.module.css";

/**
 * Board: Confirm. Asks before a push: where it goes and how much, with a warning on the
 * remote's default branch. "Do not ask again" is remembered for this repository on this phone.
 */
export function ConfirmPushSheet({ git }: { git: GitStore }) {
  const open = useStore(git.store, (s) => s.confirming);
  const status = useStore(git.store, (s) => s.status);
  const [dontAsk, setDontAsk] = useState(false);

  const branch = status?.branch ?? "";
  const target = status?.upstream ?? (status?.remote ? `${status.remote}/${branch}` : branch);

  const confirm = () => {
    const remember = dontAsk;
    setDontAsk(false);
    git.confirmPush(remember).then(
      (result) => toast(pushedMessage(result), { tone: "ok" }),
      (e: GitError) => toast(e.message, { tone: "danger" }),
    );
  };
  const cancel = () => {
    setDontAsk(false);
    git.cancelPush();
  };

  return (
    <Dialog
      open={open && status !== null}
      onClose={cancel}
      title={`Push to ${branch}?`}
      description={`This sends your commits to ${status?.remote ?? "the remote"}.`}
      leading={<Tile tone="orange" size={44}><ArrowUpIcon /></Tile>}
      actions={
        <>
          <Button onClick={cancel}>Cancel</Button>
          <Button variant="primary" onClick={confirm}>{`Push to ${branch}`}</Button>
        </>
      }
    >
      {status && (
        <>
          <dl className={styles.facts}>
            <div className={styles.fact}>
              <dt>Repository</dt>
              <dd>{status.repo}</dd>
            </div>
            <div className={styles.fact}>
              <dt>To</dt>
              <dd>{target}</dd>
            </div>
            <div className={styles.fact}>
              <dt>Commits</dt>
              <dd>{status.upstream ? `${status.ahead} ahead` : plural(status.ahead, "new commit")}</dd>
            </div>
          </dl>
          {status.default && (
            <p className={styles.warning}>
              <WarningIcon size={18} />
              <span>{branch} is your default branch. Anyone who pulls will get these changes.</span>
            </p>
          )}
          <label className={styles.remember}>
            <Toggle checked={dontAsk} onChange={setDontAsk} />
            <span>Do not ask again for this repo</span>
          </label>
        </>
      )}
    </Dialog>
  );
}
