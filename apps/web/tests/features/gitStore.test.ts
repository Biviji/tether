import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/core/api/client";
import type { Commit, GitApi, GitStatus } from "@/features/git/api";
import { createGitStore, NO_CONFIRM_KEY } from "@/features/git/store";

const STATUS: GitStatus = {
  repo: "tether", branch: "main", head: "abc1234", upstream: "origin/main", ahead: 1, behind: 0,
  remote: "origin", default: true,
  files: [
    { path: "a.py", staged: "modified", unstaged: null },
    { path: "b.py", staged: null, unstaged: "modified" },
  ],
};

const COMMIT: Commit = {
  hash: "a".repeat(40), short: "aaaaaaa", subject: "Fix", author: "Me", mine: true, date: "", pushed: false,
};

function fakeApi(over: Partial<GitApi> = {}): GitApi {
  return {
    status: vi.fn(async () => STATUS),
    diff: vi.fn(),
    stage: vi.fn(async () => STATUS),
    commit: vi.fn(async () => COMMIT),
    push: vi.fn(async () => ({ remote: "origin", target: "origin/main", commits: 1, head: COMMIT, url: null })),
    pull: vi.fn(async () => ({ target: "origin/main", commits: 2 })),
    branches: vi.fn(async () => ({ current: "main", branches: [] })),
    checkout: vi.fn(async () => ({ ...STATUS, branch: "dev" })),
    log: vi.fn(async () => ({ commits: [COMMIT] })),
    ...over,
  };
}

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
}

describe("git store", () => {
  it("runs one action at a time", async () => {
    let release!: () => void;
    const api = fakeApi({ stage: vi.fn(() => new Promise<GitStatus>((r) => { release = () => r(STATUS); })) });
    const git = createGitStore(api, null);
    await git.refresh();
    const first = git.toggle("b.py");
    expect(git.store.get().busy).toBe("stage");
    await expect(git.commit()).rejects.toMatchObject({ code: "busy" });
    expect(api.commit).not.toHaveBeenCalled();
    release();
    await first;
    expect(git.store.get().busy).toBeNull();
  });

  it("toggles a fully staged file off and anything else on", async () => {
    const api = fakeApi();
    const git = createGitStore(api, null);
    await git.refresh();
    await git.toggle("a.py");
    expect(api.stage).toHaveBeenLastCalledWith(["a.py"], false);
    await git.toggle("b.py");
    expect(api.stage).toHaveBeenLastCalledWith(["b.py"], true);
  });

  it("turns agent failures into git errors", async () => {
    const api = fakeApi({ commit: vi.fn(async () => { throw new ApiError(409, "Nothing to commit", "nothing_to_commit"); }) });
    const git = createGitStore(api, null);
    await expect(git.commit()).rejects.toEqual({ code: "nothing_to_commit", message: "Nothing to commit" });
    expect(git.store.get().busy).toBeNull();
  });

  it("commits the trimmed message, then clears it and reloads", async () => {
    const api = fakeApi();
    const git = createGitStore(api, null);
    git.setMessage("  Fix the relay \n");
    await git.commit();
    expect(api.commit).toHaveBeenCalledWith("Fix the relay");
    expect(git.store.get().message).toBe("");
    expect(api.status).toHaveBeenCalled();
    await vi.waitFor(() => expect(git.store.get().log).toEqual([COMMIT]));
  });

  it("keeps the message when the commit fails", async () => {
    const git = createGitStore(fakeApi({ commit: vi.fn(async () => { throw new Error("boom"); }) }), null);
    git.setMessage("Keep me");
    await expect(git.commit()).rejects.toMatchObject({ code: "error", message: "boom" });
    expect(git.store.get().message).toBe("Keep me");
  });

  it("refreshes the status even when a pull fails", async () => {
    const api = fakeApi({ pull: vi.fn(async () => { throw new ApiError(409, "Merge conflict", "merge_conflict"); }) });
    const git = createGitStore(api, null);
    await expect(git.pull()).rejects.toMatchObject({ code: "merge_conflict" });
    expect(api.status).toHaveBeenCalledTimes(1);
    expect(git.store.get().status).toEqual(STATUS);
  });

  it("keeps the old status on screen while it reloads, and shows why loading failed", async () => {
    const status = vi.fn<GitApi["status"]>(async () => STATUS);
    const git = createGitStore(fakeApi({ status }), null);
    await git.refresh();
    status.mockRejectedValueOnce(new ApiError(409, "Not a git repository", "not_a_repo"));
    const again = git.refresh();
    expect(git.store.get().load).toBe("ready");
    await again;
    expect(git.store.get()).toMatchObject({ load: "error", error: { code: "not_a_repo" } });
  });

  it("only applies the newest status when reloads overlap", async () => {
    const replies: ((s: GitStatus) => void)[] = [];
    const git = createGitStore(fakeApi({ status: vi.fn(() => new Promise<GitStatus>((r) => replies.push(r))) }), null);
    const older = git.refresh();
    const newer = git.refresh();
    replies[1]({ ...STATUS, branch: "new" });
    replies[0]({ ...STATUS, branch: "old" });
    await Promise.all([older, newer]);
    expect(git.store.get().status?.branch).toBe("new");
  });

  it("asks before pushing until told not to, per repository, and remembers it", async () => {
    const storage = memoryStorage();
    const api = fakeApi();
    const git = createGitStore(api, storage);
    await git.refresh();
    expect(await git.requestPush()).toBeNull();
    expect(git.store.get().confirming).toBe(true);
    expect(api.push).not.toHaveBeenCalled();

    await git.confirmPush(true);
    expect(git.store.get().confirming).toBe(false);
    expect(api.push).toHaveBeenCalledTimes(1);
    expect(JSON.parse(storage.data.get(NO_CONFIRM_KEY)!)).toEqual(["tether"]);

    const later = createGitStore(api, storage);                  // the next visit
    await later.refresh();
    expect(later.asksBeforePush()).toBe(false);
    expect(await later.requestPush()).toMatchObject({ target: "origin/main" });
    expect(later.store.get().pushed).toMatchObject({ commits: 1 });
  });

  it("still asks for other repositories and when told nothing", async () => {
    const storage = memoryStorage({ [NO_CONFIRM_KEY]: JSON.stringify(["other"]) });
    const git = createGitStore(fakeApi(), storage);
    await git.refresh();
    expect(git.asksBeforePush()).toBe(true);
    await git.confirmPush(false);
    expect(storage.data.get(NO_CONFIRM_KEY)).toBe(JSON.stringify(["other"]));
    git.cancelPush();
    expect(git.store.get().confirming).toBe(false);
  });

  it("ignores a broken saved setting", async () => {
    const git = createGitStore(fakeApi(), memoryStorage({ [NO_CONFIRM_KEY]: "{not json" }));
    await git.refresh();
    expect(git.asksBeforePush()).toBe(true);
  });

  it("forgets branches and history after a checkout", async () => {
    const api = fakeApi();
    const git = createGitStore(api, null);
    await git.loadBranches();
    git.store.set({ log: [COMMIT] });
    const log = vi.mocked(api.log);
    log.mockImplementationOnce(() => new Promise(() => {}));     // history still loading afterwards
    await git.checkout("dev");
    expect(api.checkout).toHaveBeenCalledWith("dev", false);
    expect(git.store.get()).toMatchObject({ branches: null, log: null });
    expect(git.store.get().status?.branch).toBe("dev");
  });

  it("does not fail anything when history can't load", async () => {
    const git = createGitStore(fakeApi({ log: vi.fn(async () => { throw new Error("offline"); }) }), null);
    expect(await git.loadLog()).toBe(false);
    expect(git.store.get().log).toBeNull();
  });
});
