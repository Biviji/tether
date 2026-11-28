import type { Commit, PullResult } from "./api";

/** The short messages after a git action, the same wherever it was started. */

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const committed = (commit: Commit) => `Committed ${commit.short}`;

export const pulledMessage = (result: PullResult) =>
  result.commits ? `Pulled ${plural(result.commits, "commit")} from ${result.target}` : "Already up to date";
