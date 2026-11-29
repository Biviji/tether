import type { Change, Diff, DiffLine } from "./api";

/** What the Git and Diff screens show for git's data. Pure, so it is tested without rendering. */

export type Tone = "modified" | "added" | "deleted" | "renamed" | "conflicted";

export interface Mark {
  /** The letter on the right of a change (board Git: M, A). */
  letter: string;
  tone: Tone;
  label: string;
}

/** The working copy's change if there is one, else the staged one. */
export function markOf(change: Change): Mark {
  switch (change.unstaged ?? change.staged) {
    case "added": return { letter: "A", tone: "added", label: "Added" };
    case "untracked": return { letter: "U", tone: "added", label: "New, not tracked yet" };
    case "deleted": return { letter: "D", tone: "deleted", label: "Deleted" };
    case "renamed": return { letter: "R", tone: "renamed", label: `Renamed from ${change.from ?? "another file"}` };
    case "conflicted": return { letter: "C", tone: "conflicted", label: "Conflict" };
    default: return { letter: "M", tone: "modified", label: "Modified" };
  }
}

/**
 * The checkbox: on, off, or mixed when only some of the file's changes are staged. `tapped` is a
 * tap the PC hasn't confirmed yet (GitState.staging), which the box shows meanwhile.
 */
export function stageState(change: Change, tapped?: boolean): "on" | "off" | "mixed" {
  if (tapped !== undefined) return tapped ? "on" : "off";
  if (change.staged === null) return "off";
  return change.unstaged === null ? "on" : "mixed";
}

/**
 * Which diff the Diff screen shows: the working copy's changes while there are any (they are
 * what would be staged next), else what is staged.
 */
export const showsStaged = (change: Change | undefined) => !!change && change.unstaged === null && change.staged !== null;

export interface SplitRow {
  left: DiffLine | null;
  right: DiffLine | null;
}

/**
 * Lines of one hunk side by side: unchanged lines on both sides, removed lines on the left
 * next to the lines that replaced them on the right.
 */
export function splitRows(lines: readonly DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let removed: DiffLine[] = [];
  let added: DiffLine[] = [];
  const flush = () => {
    for (let i = 0; i < Math.max(removed.length, added.length); i++) {
      rows.push({ left: removed[i] ?? null, right: added[i] ?? null });
    }
    removed = [];
    added = [];
  };
  for (const line of lines) {
    if (line.kind === "-") {
      if (added.length) flush();             // a removal after additions starts a new block
      removed.push(line);
    } else if (line.kind === "+") {
      added.push(line);
    } else {
      flush();
      rows.push({ left: line, right: line });
    }
  }
  flush();
  return rows;
}

/** Why a diff has no lines to show, or null when it has some. */
export function emptyReason(diff: Diff): string | null {
  if (diff.binary) return "This is a binary file, so there are no lines to show.";
  if (diff.hunks.length === 0) return "No changes left in this file.";
  return null;
}
