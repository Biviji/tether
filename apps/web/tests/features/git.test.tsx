import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/core/api/client";
import type { Diff, GitApi, GitStatus } from "@/features/git/api";
import { markOf, splitRows, stageState } from "@/features/git/changes";
import { DiffScreen } from "@/features/git/screens/DiffScreen";
import { GitScreen } from "@/features/git/screens/GitScreen";
import { createGitStore } from "@/features/git/store";

const STATUS: GitStatus = {
  repo: "tether", branch: "main", head: "a41c9e2", upstream: "origin/main", ahead: 0, behind: 0,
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
  render(<GitScreen git={git} online={online} onOpenDiff={onOpenDiff} />);
  return { api, git, onOpenDiff };
}

describe("git changes", () => {
  it("marks each change with a letter", () => {
    expect(STATUS.files.map((c) => markOf(c).letter)).toEqual(["M", "U", "M"]);
    expect(markOf({ path: "b", from: "a", staged: "renamed", unstaged: null })).toMatchObject({ letter: "R", label: "Renamed from a" });
    expect(markOf({ path: "x", staged: null, unstaged: "conflicted" }).letter).toBe("C");
  });

  it("shows partly staged files as mixed", () => {
    expect(STATUS.files.map(stageState)).toEqual(["on", "off", "mixed"]);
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
    expect(screen.getByText("0 ahead · 0 behind")).toBeInTheDocument();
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

  it("opens a file's diff", async () => {
    const { onOpenDiff } = renderGit();
    await userEvent.click(await screen.findByRole("button", { name: /router\.py/ }));
    expect(onOpenDiff).toHaveBeenCalledWith("src/router.py");
  });

  it("commits the staged files once there is a message", async () => {
    const { api, git } = renderGit();
    const commit = await screen.findByRole("button", { name: "Commit 2 files" });
    expect(commit).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Commit message"), "Add router");
    expect(commit).toBeEnabled();
    await userEvent.click(commit);
    expect(api.commit).toHaveBeenCalledWith("Add router");
    await waitFor(() => expect(git.store.get().message).toBe(""));
  });

  it("pushes and pulls, and not while offline", async () => {
    const { api } = renderGit();
    await userEvent.click(await screen.findByRole("button", { name: "Push" }));
    expect(api.push).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Pull" }));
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
