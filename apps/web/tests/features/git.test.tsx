import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/core/api/client";
import type { Branch, Commit, Diff, GitApi, GitStatus } from "@/features/git/api";
import { markOf, splitRows, stageState } from "@/features/git/changes";
import { BranchesSheet, branchNote } from "@/features/git/components/BranchesSheet";
import { ConfirmPushSheet } from "@/features/git/components/ConfirmPushSheet";
import { PushedCard, hostName } from "@/features/git/components/PushedCard";
import { CommitScreen } from "@/features/git/screens/CommitScreen";
import { DiffScreen } from "@/features/git/screens/DiffScreen";
import { HistoryScreen } from "@/features/git/screens/HistoryScreen";
import { GitScreen } from "@/features/git/screens/GitScreen";
import { NO_CONFIRM_KEY, createGitStore } from "@/features/git/store";
import { ago } from "@/features/git/time";

beforeEach(() => localStorage.clear());

const STATUS: GitStatus = {
  repo: "tether", branch: "main", head: "a41c9e2", upstream: "origin/main", ahead: 2, behind: 0,
  remote: "origin", default: true,
  files: [
    { path: "apps/desktop-agent/agent.py", staged: "modified", unstaged: null },
    { path: "src/router.py", staged: null, unstaged: "untracked" },
    { path: "README.md", staged: "modified", unstaged: "modified" },
  ],
};

const DIFF: Diff = {
  path: "apps/desktop-agent/agent.py", staged: true, binary: false, added: 2, removed: 1, truncated: false,
  hunks: [
    {
      header: "@@ -12,3 +12,4 @@ async def ws_endpoint",
      lines: [
        { kind: " ", old: 12, new: 12, text: "await ws.accept()" },
        { kind: "-", old: 13, new: null, text: 'data = msg["text"]' },
        { kind: "+", old: null, new: 13, text: 'data = msg["text"].strip()' },
        { kind: "+", old: null, new: 14, text: 'log.info("saved")' },
      ],
    },
    { header: "@@ -30,1 +31,1 @@ def main", lines: [{ kind: " ", old: 30, new: 31, text: "main()" }] },
  ],
};

function fakeApi(overrides: Partial<GitApi> = {}): GitApi {
  return {
    status: vi.fn(async () => STATUS),
    diff: vi.fn(async () => DIFF),
    stage: vi.fn(async () => STATUS),
    commit: vi.fn(async () => ({ hash: "b".repeat(40), short: "bbbbbbb", subject: "x", author: "Me", mine: true, date: "", pushed: false })),
    push: vi.fn(async () => ({ remote: "origin", target: "origin/main", commits: 1, head: { hash: "b", short: "b", subject: "", author: "", mine: true, date: "", pushed: true }, url: null })),
    pull: vi.fn(async () => ({ target: "origin/main", commits: 0 })),
    branches: vi.fn(async () => ({ current: "main", branches: [] })),
    checkout: vi.fn(async () => STATUS),
    log: vi.fn(async () => ({ commits: [] })),
    ...overrides,
  };
}

function renderGit(api = fakeApi(), online = true) {
  const git = createGitStore(api);
  const onOpenDiff = vi.fn();
  const onCommit = vi.fn();
  const onBranches = vi.fn();
  const onHistory = vi.fn();
  render(
    <>
      <GitScreen git={git} online={online} onOpenDiff={onOpenDiff} onCommit={onCommit} onBranches={onBranches} onHistory={onHistory} />
      <ConfirmPushSheet git={git} />
    </>,
  );
  return { api, git, onOpenDiff, onCommit, onBranches, onHistory };
}

describe("git changes", () => {
  it("marks each change with a letter", () => {
    expect(STATUS.files.map((c) => markOf(c).letter)).toEqual(["M", "U", "M"]);
    expect(markOf({ path: "b", from: "a", staged: "renamed", unstaged: null })).toMatchObject({ letter: "R", label: "Renamed from a" });
    expect(markOf({ path: "x", staged: null, unstaged: "conflicted" }).letter).toBe("C");
  });

  it("shows partly staged files as mixed", () => {
    expect(STATUS.files.map((change) => stageState(change))).toEqual(["on", "off", "mixed"]);
  });

  it("puts removed lines next to the lines that replaced them", () => {
    const rows = splitRows(DIFF.hunks[0].lines);
    expect(rows.map((r) => [r.left?.text ?? null, r.right?.text ?? null])).toEqual([
      ["await ws.accept()", "await ws.accept()"],
      ['data = msg["text"]', 'data = msg["text"].strip()'],
      [null, 'log.info("saved")'],
    ]);
  });
});

describe("Git screen", () => {
  it("shows the branch and the changes with their staged state", async () => {
    renderGit();
    const list = await screen.findByRole("list", { name: "Changes" });
    expect(screen.getByText("main")).toBeInTheDocument();
    expect(screen.getByText("2 ahead · 0 behind")).toBeInTheDocument();
    expect(screen.getByText("3 files")).toBeInTheDocument();
    const boxes = within(list).getAllByRole("checkbox");
    expect(boxes.map((b) => b.getAttribute("aria-checked"))).toEqual(["true", "false", "mixed"]);
    expect(boxes[0]).toHaveAccessibleName("Unstage agent.py");
    expect(boxes[1]).toHaveAccessibleName("Stage router.py");
  });

  it("stages and unstages with the checkbox", async () => {
    const { api } = renderGit();
    await userEvent.click(await screen.findByRole("checkbox", { name: "Stage router.py" }));
    expect(api.stage).toHaveBeenCalledWith(["src/router.py"], true);
    await userEvent.click(screen.getByRole("checkbox", { name: "Unstage agent.py" }));
    expect(api.stage).toHaveBeenCalledWith(["apps/desktop-agent/agent.py"], false);
    await userEvent.click(screen.getByRole("checkbox", { name: "Stage README.md" }));   // mixed: stage the rest
    expect(api.stage).toHaveBeenLastCalledWith(["README.md"], true);
  });

  it("ticks the box on the tap, and keeps the others usable while the PC catches up", async () => {
    const api = fakeApi({ stage: vi.fn(() => new Promise<GitStatus>(() => {})) });   // the PC never answers
    renderGit(api);
    await userEvent.click(await screen.findByRole("checkbox", { name: "Stage router.py" }));
    const box = screen.getByRole("checkbox", { name: "Unstage router.py" });
    expect(box).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: "Unstage agent.py" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Commit 3 files" })).toBeEnabled();
  });

  it("opens a file's diff", async () => {
    const { onOpenDiff } = renderGit();
    await userEvent.click(await screen.findByRole("button", { name: /router\.py/ }));
    expect(onOpenDiff).toHaveBeenCalledWith("src/router.py");
  });

  it("opens Commit with the staged files, keeping the message", async () => {
    const { git, onCommit } = renderGit();
    await userEvent.type(await screen.findByLabelText("Commit message"), "Add router");
    expect(git.store.get().message).toBe("Add router");
    await userEvent.click(await screen.findByRole("button", { name: "Commit 2 files" }));
    expect(onCommit).toHaveBeenCalled();
  });

  it("asks before pushing, then pushes", async () => {
    const { api } = renderGit();
    await userEvent.click(await screen.findByRole("button", { name: "Push" }));
    expect(api.push).not.toHaveBeenCalled();
    const sheet = screen.getByRole("dialog", { name: "Push to main?" });
    expect(sheet).toHaveTextContent("origin/main");
    expect(sheet).toHaveTextContent("2 ahead");
    expect(sheet).toHaveTextContent("main is your default branch");
    await userEvent.click(within(sheet).getByRole("button", { name: "Push to main" }));
    expect(api.push).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("cancels a push, and stops asking once told not to", async () => {
    const { api } = renderGit();
    await userEvent.click(await screen.findByRole("button", { name: "Push" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.push).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Push" }));
    await userEvent.click(screen.getByRole("switch", { name: "Do not ask again for this repo" }));
    await userEvent.click(screen.getByRole("button", { name: "Push to main" }));
    expect(JSON.parse(localStorage.getItem(NO_CONFIRM_KEY) ?? "[]")).toEqual(["tether"]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Push" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Push" }));
    expect(api.push).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("has nothing to push when the upstream has every commit", async () => {
    renderGit(fakeApi({ status: vi.fn(async () => ({ ...STATUS, ahead: 0 })) }));
    expect(await screen.findByRole("button", { name: "Push" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Pull" })).toBeEnabled();
  });

  it("opens Branches from the branch and History from ahead / behind", async () => {
    const { onBranches, onHistory } = renderGit();
    await userEvent.click(await screen.findByRole("button", { name: "Branch main, switch branch" }));
    expect(onBranches).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "2 ahead · 0 behind, show history" }));
    expect(onHistory).toHaveBeenCalled();
  });

  it("pulls", async () => {
    const { api } = renderGit();
    await userEvent.click(await screen.findByRole("button", { name: "Pull" }));
    expect(api.pull).toHaveBeenCalled();
  });

  it("disables every action offline", async () => {
    renderGit(fakeApi(), false);
    expect(await screen.findByRole("button", { name: "Push" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Pull" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Stage router.py" })).toBeDisabled();
  });

  it("says when the project isn't a repository", async () => {
    renderGit(fakeApi({ status: vi.fn().mockRejectedValue(new ApiError(409, "Run git init on the PC.", "not_a_repo")) }));
    expect(await screen.findByRole("heading", { name: "Not a git repository" })).toBeInTheDocument();
    expect(screen.getByText("Run git init on the PC.")).toBeInTheDocument();
  });

  it("says what to do without a remote or upstream", async () => {
    renderGit(fakeApi({ status: vi.fn(async () => ({ ...STATUS, upstream: null, remote: null, files: [] })) }));
    expect(await screen.findByText("No remote")).toBeInTheDocument();
    expect(screen.getByText(/Nothing to commit/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Push" })).toBeDisabled();
  });
});

describe("Diff screen", () => {
  async function renderDiff(api = fakeApi()) {
    const git = createGitStore(api);
    await git.refresh();
    const onClose = vi.fn();
    render(<DiffScreen git={git} path="apps/desktop-agent/agent.py" online onClose={onClose} />);
    await screen.findByText("@@ -12,3 +12,4 @@ async def ws_endpoint");
    return { api, onClose };
  }

  it("shows the staged diff of a staged file, with counts and line numbers", async () => {
    const { api } = await renderDiff();
    expect(api.diff).toHaveBeenCalledWith("apps/desktop-agent/agent.py", true);
    expect(screen.getByLabelText("2 added, 1 removed")).toBeInTheDocument();
    expect(screen.getByText('log.info("saved")').parentElement).toHaveTextContent('14+log.info("saved")');
  });

  it("switches to side by side", async () => {
    await renderDiff();
    await userEvent.click(screen.getByRole("button", { name: "Split" }));
    expect(screen.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByText("await ws.accept()")).toHaveLength(2);
  });

  it("unstages the file and goes back", async () => {
    const { api, onClose } = await renderDiff();
    await userEvent.click(screen.getByRole("button", { name: "Unstage file" }));
    expect(api.stage).toHaveBeenCalledWith(["apps/desktop-agent/agent.py"], false);
    await userEvent.click(screen.getByRole("button", { name: "Back to changes" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("Commit screen", () => {
  async function renderCommit(api = fakeApi()) {
    const git = createGitStore(api);
    await git.refresh();
    const onClose = vi.fn();
    render(<><CommitScreen git={git} online onClose={onClose} /><ConfirmPushSheet git={git} /></>);
    return { api, git, onClose };
  }

  it("lists what will be committed", async () => {
    await renderCommit();
    const list = screen.getByRole("list", { name: "Staged · 2 files" });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["agent.pyM", "README.mdM"]);
    expect(screen.getByText("main")).toBeInTheDocument();
  });

  it("needs a message, then commits only", async () => {
    const { api, git, onClose } = await renderCommit();
    const only = screen.getByRole("button", { name: "Commit only" });
    expect(only).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Message"), "Add router");
    await userEvent.click(only);
    expect(api.commit).toHaveBeenCalledWith("Add router");
    expect(onClose).toHaveBeenCalled();
    expect(api.push).not.toHaveBeenCalled();
    expect(git.store.get().message).toBe("");
  });

  it("commits and then asks to push", async () => {
    const { api } = await renderCommit();
    await userEvent.type(screen.getByLabelText("Message"), "Add router");
    await userEvent.click(screen.getByRole("button", { name: "Commit & push" }));
    expect(api.commit).toHaveBeenCalled();
    await userEvent.click(await screen.findByRole("button", { name: "Push to main" }));
    expect(api.push).toHaveBeenCalled();
  });

  it("leaves a file out of the commit", async () => {
    const { api } = await renderCommit();
    await userEvent.click(screen.getByRole("checkbox", { name: "Leave out agent.py" }));
    expect(api.stage).toHaveBeenCalledWith(["apps/desktop-agent/agent.py"], false);
  });

  it("offers only Commit without a remote", async () => {
    await renderCommit(fakeApi({ status: vi.fn(async () => ({ ...STATUS, remote: null, upstream: null })) }));
    expect(screen.queryByRole("button", { name: "Commit & push" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Commit only" })).toBeInTheDocument();
  });
});

describe("relative times", () => {
  const now = new Date(2026, 10, 28, 15, 0).getTime();
  const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m, d, h, min).toISOString();

  it("says how long ago, then the date", () => {
    expect(ago(new Date(now - 20_000).toISOString(), now)).toBe("just now");
    expect(ago(new Date(now - 60_000).toISOString(), now)).toBe("a minute ago");
    expect(ago(new Date(now - 5 * 60_000).toISOString(), now)).toBe("5 minutes ago");
    expect(ago(at(2026, 10, 28, 13), now)).toBe("2 hours ago");
    expect(ago(at(2026, 10, 27, 23), now)).toBe("yesterday");
    expect(ago(at(2026, 10, 25), now)).toBe("3 days ago");
    expect(ago(at(2026, 9, 12), now)).toBe("12 Oct");
    expect(ago(at(2025, 9, 12), now)).toBe("12 Oct 2025");
    expect(ago("not a date", now)).toBe("");
  });
});

const BRANCHES: Branch[] = [
  { name: "main", current: true, remote: false, upstream: "origin/main", ahead: 0, behind: 0, date: new Date().toISOString() },
  { name: "feature/relay", current: false, remote: false, upstream: null, ahead: 3, behind: 0, date: "2026-01-01T00:00:00Z" },
  { name: "origin/dev", current: false, remote: true, upstream: null, ahead: 0, behind: 0, date: "2026-01-01T00:00:00Z" },
];

describe("Branches sheet", () => {
  async function renderBranches(api = fakeApi({ branches: vi.fn(async () => ({ current: "main", branches: BRANCHES })) })) {
    const git = createGitStore(api);
    await git.refresh();
    const onClose = vi.fn();
    render(<BranchesSheet git={git} open online onClose={onClose} />);
    await screen.findByRole("list", { name: "Branches" });
    return { api, onClose };
  }

  it("notes each branch", () => {
    expect(BRANCHES.map((b) => branchNote(b))).toEqual(["Updated just now", "3 commits ahead", "Remote only"]);
  });

  it("lists the branches with the current one marked", async () => {
    await renderBranches();
    expect(screen.getByText("3 branches")).toBeInTheDocument();
    const rows = within(screen.getByRole("list", { name: "Branches" })).getAllByRole("button");
    expect(rows.map((r) => r.textContent)).toEqual(["mainUpdated just now", "feature/relay3 commits ahead", "origin/devRemote only"]);
    expect(rows[0]).toHaveAttribute("aria-current", "true");
  });

  it("finds a branch by name", async () => {
    await renderBranches();
    await userEvent.type(screen.getByRole("searchbox", { name: "Find a branch" }), "DEV");
    expect(within(screen.getByRole("list", { name: "Branches" })).getAllByRole("button")).toHaveLength(1);
    await userEvent.type(screen.getByRole("searchbox"), "zzz");
    expect(screen.getByText("No branch matches “DEVzzz”.")).toBeInTheDocument();
  });

  it("switches to another branch, or a remote one", async () => {
    const { api, onClose } = await renderBranches();
    await userEvent.click(screen.getByRole("button", { name: /origin\/dev/ }));
    expect(api.checkout).toHaveBeenCalledWith("origin/dev", false);
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("just closes on the current branch", async () => {
    const { api, onClose } = await renderBranches();
    await userEvent.click(screen.getByRole("button", { name: /^main/ }));
    expect(api.checkout).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("starts a new branch from the current one", async () => {
    const { api } = await renderBranches();
    await userEvent.click(screen.getByRole("button", { name: "New branch from main" }));
    const name = screen.getByRole("textbox", { name: "Branch name" });
    expect(name).toHaveFocus();
    const create = screen.getByRole("button", { name: "Create branch" });
    expect(create).toBeDisabled();
    await userEvent.type(name, "fix two sum");
    await userEvent.click(create);
    expect(api.checkout).toHaveBeenCalledWith("fix-two-sum", true);
  });
});

describe("History screen", () => {
  const commit = (subject: string, pushed: boolean, mine = true): Commit => ({
    hash: subject, short: subject.slice(0, 7), subject, author: "Them", mine, date: new Date().toISOString(), pushed,
  });

  it("shows the commits newest first, marking the ones not pushed yet", async () => {
    const api = fakeApi({ log: vi.fn(async () => ({ commits: [commit("Add router", false), commit("Initial commit", true, false)] })) });
    const git = createGitStore(api);
    await git.refresh();
    const onClose = vi.fn();
    render(<HistoryScreen git={git} onClose={onClose} />);
    const items = await screen.findAllByRole("listitem");
    expect(items.map((li) => li.getAttribute("data-pushed"))).toEqual(["false", "true"]);
    expect(items[0]).toHaveTextContent("Add router");
    expect(items[0]).toHaveTextContent("You · just now · not pushed yet");
    expect(items[1]).toHaveTextContent("Them · just now");
    expect(screen.getByText("main")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Back to Git" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("says when there are no commits or the history can't load", async () => {
    const { unmount } = render(<HistoryScreen git={createGitStore(fakeApi())} onClose={vi.fn()} />);
    expect(await screen.findByText(/No commits yet/)).toBeInTheDocument();
    unmount();
    render(<HistoryScreen git={createGitStore(fakeApi({ log: vi.fn().mockRejectedValue(new Error("x")) }))} onClose={vi.fn()} />);
    expect(await screen.findByText("Couldn't load the history.")).toBeInTheDocument();
  });
});

describe("Pushed card", () => {
  const head = { hash: "a".repeat(40), short: "a41c9e2", subject: "Add websocket relay endpoint", author: "Me", mine: true, date: "", pushed: true };

  it("shows what was pushed and where, then closes", async () => {
    const api = fakeApi({ push: vi.fn(async () => ({ remote: "origin", target: "origin/main", commits: 3, head, url: "https://github.com/me/tether/commit/aaa" })) });
    const git = createGitStore(api, null);
    await git.refresh();
    render(<PushedCard git={git} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await git.push();
    const card = await screen.findByRole("dialog", { name: "Pushed to origin" });
    expect(card).toHaveTextContent("3 commits are now on origin/main.");
    expect(card).toHaveTextContent("Add websocket relay endpoint");
    expect(card).toHaveTextContent("a41c9e2");
    expect(within(card).getByRole("link", { name: "View on GitHub" })).toHaveAttribute("href", "https://github.com/me/tether/commit/aaa");
    await userEvent.click(within(card).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(git.store.get().pushed).toBeNull();
  });

  it("has no link without a web page for the remote", async () => {
    const git = createGitStore(fakeApi(), null);
    await git.refresh();
    render(<PushedCard git={git} />);
    await git.push();
    const card = await screen.findByRole("dialog", { name: "Pushed to origin" });
    expect(card).toHaveTextContent("1 commit is now on origin/main.");
    expect(within(card).queryByRole("link")).not.toBeInTheDocument();
  });

  it("names the host", () => {
    expect(hostName("https://gitlab.com/a/b/-/commit/1")).toBe("GitLab");
    expect(hostName("not a url")).toBe("the web");
  });
});
