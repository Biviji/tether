"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/Button";
import { Dialog } from "@/components/Dialog";
import { toast } from "@/components/Toast";
import { useStore } from "@/core/store/createStore";
import { CheckIcon, GitIcon, SearchIcon } from "@/design/icons";
import type { Branch } from "../api";
import { plural } from "../feedback";
import type { GitError, GitStore } from "../store";
import { ago } from "../time";
import styles from "./BranchesSheet.module.css";

export interface BranchesSheetProps {
  git: GitStore;
  open: boolean;
  online: boolean;
  onClose: () => void;
}

/** The second line of a branch (board Branches). */
export function branchNote(branch: Branch, now = Date.now()): string {
  if (branch.remote) return "Remote only";
  const parts = [];
  if (branch.ahead) parts.push(`${plural(branch.ahead, "commit")} ahead`);
  if (branch.behind) parts.push(`${branch.behind} behind`);
  return parts.length ? parts.join(" · ") : `Updated ${ago(branch.date, now)}`;
}

/**
 * Board: Branches. Switch to a local branch, or to a remote one (which makes a local branch
 * that tracks it), or start a new branch from the current one.
 */
export function BranchesSheet({ git, open, online, onClose }: BranchesSheetProps) {
  const branches = useStore(git.store, (s) => s.branches);
  const current = useStore(git.store, (s) => s.status?.branch ?? null);
  const busy = useStore(git.store, (s) => s.busy);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);

  // Mounted for each opening, so the search and New branch start empty every time.
  useEffect(() => {
    if (open) git.loadBranches().catch((e: GitError) => setFailed(e.message));
  }, [git, open]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (branches ?? []).filter((b) => b.name.toLowerCase().includes(q));
  }, [branches, query]);

  const done = (message: string) => {
    toast(message, { tone: "ok" });
    onClose();
  };
  const fail = (e: GitError) => toast(e.message, { tone: "danger" });

  const switchTo = (branch: Branch) => {
    if (branch.current) {
      onClose();
      return;
    }
    git.checkout(branch.name).then((s) => done(`Switched to ${s.branch ?? branch.name}`), fail);
  };

  const startNew = () => {
    // Show the name field and focus it inside this tap: iOS only opens the keyboard then.
    flushSync(() => {
      setCreating(true);
      setQuery("");
    });
    field.current?.focus();
  };

  const name = query.trim().replace(/\s+/g, "-");     // "my fix" → "my-fix", as people mean it
  const create = () => {
    if (name) git.checkout(name, true).then(() => done(`Created ${name}`), fail);
  };

  const count = branches?.length ?? 0;
  const from = current ?? "here";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={
        <span className={styles.titleRow}>
          {creating ? "New branch" : "Switch branch"}
          {!creating && branches && <span className={styles.count}>{plural(count, "branch", "branches")}</span>}
        </span>
      }
      description={creating ? `Starts from ${from}, with your changes.` : undefined}
      actions={
        creating ? (
          <>
            <Button onClick={() => setCreating(false)}>Back</Button>
            <Button variant="primary" disabled={!online || !name || busy !== null} onClick={create}>Create branch</Button>
          </>
        ) : (
          <Button block disabled={!online || busy !== null || !current} onClick={startNew}>{`New branch from ${from}`}</Button>
        )
      }
    >
      <label className={styles.field}>
        {!creating && <SearchIcon size={18} />}
        <span className="visually-hidden">{creating ? "Branch name" : "Find a branch"}</span>
        <input
          ref={field}
          type={creating ? "text" : "search"}
          placeholder={creating ? "e.g. fix/two-sum" : "Find a branch"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && creating) create();
          }}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint={creating ? "done" : "search"}
        />
      </label>

      {!creating && (
        failed ? (
          <p className={styles.note}>{failed}</p>
        ) : !branches ? (
          <p className={styles.note} aria-live="polite">Loading branches…</p>
        ) : shown.length === 0 ? (
          <p className={styles.note}>No branch matches “{query.trim()}”.</p>
        ) : (
          <ul className={styles.list} aria-label="Branches">
            {shown.map((branch) => (
              <li key={branch.name}>
                <button
                  type="button"
                  className={styles.branch}
                  aria-current={branch.current || undefined}
                  disabled={!branch.current && (!online || busy !== null)}
                  onClick={() => switchTo(branch)}
                >
                  <GitIcon size={18} className={styles.icon} />
                  <span className={styles.text}>
                    <span className={styles.name}>{branch.name}</span>
                    <span className={styles.detail}>{branchNote(branch)}</span>
                  </span>
                  {branch.current && <CheckIcon size={18} className={styles.check} />}
                </button>
              </li>
            ))}
          </ul>
        )
      )}
    </Dialog>
  );
}
