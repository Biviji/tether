import type { ApiClient } from "@/core/api/client";
import type { RunKind, RunReason } from "@/core/socket/protocol";

/**
 * Run history, /api/run/* ("Run history" in packages/protocol/PROTOCOL.md and openapi.yaml).
 * Starting and stopping go over the socket instead, because the output streams back there.
 */

export type RunState = "waiting" | "running" | "done";

export interface Run {
  id: string;
  kind: RunKind;
  /** The command line it runs, e.g. "python leetcode/two_sum.py". */
  command: string;
  /** Project-relative folder; "." for the project root. */
  cwd: string;
  state: RunState;
  /** ISO 8601, when it was asked for. */
  started: string;
  /** Seconds; null while it runs. */
  duration: number | null;
  /** Set once it is done. */
  reason: RunReason | null;
  /** The exit code; null unless reason is "exited". */
  code: number | null;
}

export interface RunWithOutput extends Run {
  /** The output so far: the last 100,000 characters. */
  output: string;
  /** How many characters came before `output`. */
  at: number;
}

export interface RunApi {
  history(): Promise<{ runs: Run[] }>;
  get(id: string): Promise<RunWithOutput>;
}

export function createRunApi(api: ApiClient): RunApi {
  return {
    history: () => api.getJson("/api/run/runs"),
    get: (id) => api.getJson(`/api/run/runs/${encodeURIComponent(id)}`),
  };
}
