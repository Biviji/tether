import type { ApiClient } from "@/core/api/client";

/** Git endpoints, /api/git/* (the git section of packages/protocol/PROTOCOL.md and openapi.yaml). */

export type ChangeKind = "added" | "modified" | "deleted" | "renamed" | "untracked" | "conflicted";

export interface Change {
  path: string;
  /** The old path of a rename. */
  from?: string;
  staged: ChangeKind | null;
  unstaged: ChangeKind | null;
}

export interface GitStatus {
  /** Repository folder name. */
  repo: string;
  /** Null when detached. */
  branch: string | null;
  /** Short hash; null before the first commit. */
  head: string | null;
  /** E.g. "origin/main". */
  upstream: string | null;
  ahead: number;
  behind: number;
  remote: string | null;
  /** The branch is the remote's default branch. */
  default: boolean;
  files: Change[];
}

export interface DiffLine {
  kind: " " | "+" | "-";
  old: number | null;
  new: number | null;
  text: string;
}

export interface Diff {
  path: string;
  staged: boolean;
  binary: boolean;
  added: number;
  removed: number;
  truncated: boolean;
  hunks: { header: string; lines: DiffLine[] }[];
}

export interface Commit {
  hash: string;
  short: string;
  subject: string;
  author: string;
  /** Author email is the PC's user.email. */
  mine: boolean;
  /** ISO 8601. */
  date: string;
  /** Already on a remote. */
  pushed: boolean;
}

export interface Branch {
  name: string;
  current: boolean;
  /** Only on the remote, e.g. "origin/dev". */
  remote: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
  date: string;
}

export interface PushResult {
  remote: string;
  /** E.g. "origin/main". */
  target: string;
  commits: number;
  head: Commit;
  /** The head commit on GitHub, GitLab or Bitbucket. */
  url: string | null;
}

export interface PullResult {
  target: string;
  commits: number;
}

export interface GitApi {
  status(): Promise<GitStatus>;
  diff(path: string, staged: boolean): Promise<Diff>;
  stage(paths: string[], staged: boolean): Promise<GitStatus>;
  commit(message: string): Promise<Commit>;
  push(): Promise<PushResult>;
  pull(): Promise<PullResult>;
  branches(): Promise<{ current: string | null; branches: Branch[] }>;
  checkout(branch: string, create: boolean): Promise<GitStatus>;
  log(limit: number): Promise<{ commits: Commit[] }>;
}

const query = (params: Record<string, string | number | boolean>) =>
  new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();

export function createGitApi(api: ApiClient): GitApi {
  return {
    status: () => api.getJson("/api/git/status"),
    diff: (path, staged) => api.getJson(`/api/git/diff?${query({ path, staged })}`),
    stage: (paths, staged) => api.postJson("/api/git/stage", { paths, staged }),
    commit: (message) => api.postJson("/api/git/commit", { message }),
    push: () => api.postJson("/api/git/push"),
    pull: () => api.postJson("/api/git/pull"),
    branches: () => api.getJson("/api/git/branches"),
    checkout: (branch, create) => api.postJson("/api/git/checkout", { branch, create }),
    log: (limit) => api.getJson(`/api/git/log?${query({ limit })}`),
  };
}
