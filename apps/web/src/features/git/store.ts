import { ApiError } from "@/core/api/client";
import { createStore } from "@/core/store/createStore";
import type { Branch, Change, Commit, Diff, GitApi, GitStatus, PullResult, PushResult } from "./api";

/**
 * The repository as the Git screens show it: status, branches, history, the commit message
 * being written and which action is running. No DOM. Actions resolve with the agent's reply
 * or reject with a GitError, which screens show; status always comes from the PC.
 */

export type GitAction = "stage" | "commit" | "push" | "pull" | "checkout";

export interface GitError {
  /** The agent's code (PROTOCOL.md git codes, e.g. "not_a_repo", "rejected"), or "offline". */
  code: string;
  message: string;
}

export interface GitState {
  status: GitStatus | null;
  load: "idle" | "loading" | "ready" | "error";
  /** Why status couldn't be loaded, e.g. not_a_repo. */
  error: GitError | null;
  /** One action at a time: the PC runs git calls one by one anyway. */
  busy: GitAction | null;
  /** The commit message being written; kept while switching views. */
  message: string;
  branches: Branch[] | null;
  log: Commit[] | null;
  /** The last push, for the Pushed screen. */
  pushed: PushResult | null;
  /** The Confirm push sheet is open. */
  confirming: boolean;
}

export const LOG_LIMIT = 50;

/** Repositories whose pushes go without the Confirm sheet ("Do not ask again"), on this phone. */
export const NO_CONFIRM_KEY = "tether.git.pushWithoutAsking";

type KeyValue = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): KeyValue | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readNoConfirm(storage: KeyValue | null): string[] {
  try {
    const value: unknown = JSON.parse(storage?.getItem(NO_CONFIRM_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function toGitError(err: unknown): GitError {
  if (err instanceof ApiError) return { code: err.code, message: err.message };
  return { code: "error", message: err instanceof Error ? err.message : String(err) };
}

/** Fully staged: the checkbox is on. A file with staged and unstaged changes counts as not. */
export const isStaged = (change: Change) => change.staged !== null && change.unstaged === null;

export const stagedFiles = (status: GitStatus | null) => status?.files.filter((c) => c.staged !== null) ?? [];

export function createGitStore(api: GitApi, storage: KeyValue | null = browserStorage()) {
  const store = createStore<GitState>({
    status: null, load: "idle", error: null, busy: null, message: "", branches: null, log: null, pushed: null,
    confirming: false,
  });
  const noConfirm = new Set(readNoConfirm(storage));
  let loads = 0;

  /** Run one action: refuses while another runs, and turns failures into GitErrors. */
  async function run<T>(action: GitAction, work: () => Promise<T>): Promise<T> {
    if (store.get().busy) throw { code: "busy", message: "Git is still busy with the last action" } satisfies GitError;
    store.set({ busy: action });
    try {
      return await work();
    } catch (err) {
      throw toGitError(err);
    } finally {
      store.set({ busy: null });
    }
  }

  const setStatus = (status: GitStatus) => store.set({ status, load: "ready", error: null });

  async function refresh(): Promise<void> {
    const id = ++loads;
    store.set((s) => ({ load: s.status ? s.load : "loading" }));     // keep showing the old status meanwhile
    try {
      const status = await api.status();
      if (id === loads) setStatus(status);
    } catch (err) {
      if (id === loads) store.set({ load: "error", error: toGitError(err) });
    }
  }

  function stage(paths: string[], staged: boolean): Promise<GitStatus> {
    return run("stage", async () => {
      const status = await api.stage(paths, staged);
      setStatus(status);
      return status;
    });
  }

  /** Whether Push asks first (board Confirm), unless "Do not ask again" was set for this repo. */
  const asksBeforePush = () => !noConfirm.has(store.get().status?.repo ?? "");

  function push(): Promise<PushResult> {
    return run("push", async () => {
      const pushed = await api.push();
      store.set({ pushed });
      await refresh();
      void loadLog();
      return pushed;
    });
  }

  /** Resolves false when it failed: history is extra, so nothing else has to wait for it or fail with it. */
  async function loadLog(): Promise<boolean> {
    try {
      store.set({ log: (await api.log(LOG_LIMIT)).commits });
      return true;
    } catch {
      return false;
    }
  }

  return {
    store,
    refresh,
    loadLog,
    stage,

    setMessage: (message: string) => store.set({ message }),

    /** Tap on a file's checkbox: stage it, or unstage it if it is fully staged. */
    toggle(path: string): Promise<GitStatus> {
      const change = store.get().status?.files.find((c) => c.path === path);
      return stage([path], !(change && isStaged(change)));
    },

    /** Commits what is staged with the message being written, then clears it. */
    commit(): Promise<Commit> {
      return run("commit", async () => {
        const commit = await api.commit(store.get().message.trim());
        store.set({ message: "" });
        await refresh();
        void loadLog();
        return commit;
      });
    },

    push,

    asksBeforePush,

    /** Push, or open the Confirm sheet first: resolves with null when it asked. */
    requestPush(): Promise<PushResult | null> {
      if (asksBeforePush()) {
        store.set({ confirming: true });
        return Promise.resolve(null);
      }
      return push();
    },

    /** "Push to …" on the Confirm sheet. */
    confirmPush(dontAskAgain: boolean): Promise<PushResult> {
      store.set({ confirming: false });
      const repo = store.get().status?.repo;
      if (dontAskAgain && repo) {
        noConfirm.add(repo);
        try {
          storage?.setItem(NO_CONFIRM_KEY, JSON.stringify([...noConfirm]));
        } catch {
          // Full or blocked: it asks again next time, which is harmless.
        }
      }
      return push();
    },

    cancelPush: () => store.set({ confirming: false }),

    pull(): Promise<PullResult> {
      return run("pull", async () => {
        try {
          return await api.pull();
        } finally {
          await refresh();                    // also after a conflict: status lists the files
          void loadLog();
        }
      });
    },

    async loadBranches(): Promise<void> {
      try {
        store.set({ branches: (await api.branches()).branches });
      } catch (err) {
        throw toGitError(err);
      }
    },

    checkout(branch: string, create = false): Promise<GitStatus> {
      return run("checkout", async () => {
        const status = await api.checkout(branch, create);
        setStatus(status);
        store.set({ branches: null, log: null });
        void loadLog();
        return status;
      });
    },

    async diff(path: string, staged: boolean): Promise<Diff> {
      try {
        return await api.diff(path, staged);
      } catch (err) {
        throw toGitError(err);
      }
    },

    clearPushed: () => store.set({ pushed: null }),
  };
}

export type GitStore = ReturnType<typeof createGitStore>;
