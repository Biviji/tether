"""
Git for the phone: status, diff, stage, commit, push, pull, branches and log of the
project's repository, through the PC's own git (infrastructure/git/git_cli.py).

Scope: git runs in the project folder, and when the repository is bigger than the
project only changes inside the project are listed, staged and diffed; a commit is
refused while something outside the project is staged. Paths from the phone go
through the same PathValidator as file edits, so excluded folders stay out of reach.

Calls run one at a time (git's own index lock would make a second one fail), off the
WebSocket loop: routers are plain functions that FastAPI runs on a thread pool.
"""
from __future__ import annotations

import re
import threading
from collections.abc import Iterable
from dataclasses import dataclass

from core.errors import NotFoundError, ValidationError
from infrastructure.filesystem.path_validator import PathValidator
from infrastructure.git.git_cli import GitCli, GitNotInstalled, GitResult, GitTimedOut
from modules.git.exceptions import (
    GitAuthError, GitCommandError, GitMissingError, GitTimeoutError, MergeConflictError, NoRemoteError,
    NotARepoError, NothingToCommitError, PushRejectedError,
)
from modules.git.models import Branches, Commit, Diff, PullResult, PushResult, Status
from modules.git.parse import (
    BRANCH_FORMAT, LOG_FORMAT, StatusHeader, commit_url, parse_branches, parse_diff, parse_log, parse_status,
)

LOCAL_TIMEOUT = 15.0
COMMIT_TIMEOUT = 60.0           # hooks may run linters or tests
NETWORK_TIMEOUT = 60.0
MAX_DIFF_LINES = 5000           # a phone can't usefully show more
MAX_LOG = 200
DEFAULT_BRANCHES = ("main", "master")   # when the remote's default isn't known locally

_AUTH = re.compile(r"authentication failed|could not read (username|password)|terminal prompts disabled|"
                   r"permission denied \(publickey|access denied|returned error: 40[13]|invalid username or password",
                   re.IGNORECASE)
_REJECTED = re.compile(r"\[rejected\]|non-fast-forward|fetch first|\[remote rejected\]", re.IGNORECASE)
_NETWORK = re.compile(r"could not resolve host|unable to access|connection (timed out|refused)|"
                      r"could not read from remote repository|network is unreachable", re.IGNORECASE)


@dataclass(frozen=True)
class _Repo:
    name: str               # the repository's folder name
    prefix: str             # the project's folder inside it: "" or "sub/dir/"


class GitService:
    def __init__(self, cli: GitCli, paths: PathValidator, max_diff_lines: int = MAX_DIFF_LINES):
        self._cli = cli
        self._paths = paths
        self._max_diff_lines = max_diff_lines
        self._lock = threading.Lock()

    # ------------------------------------------------------------------ reading
    def status(self) -> Status:
        with self._lock:
            return self._status(self._repo())

    def diff(self, path: str, staged: bool = False) -> Diff:
        with self._lock:
            self._repo()
            rel = self._rel(path)
            args = ["diff", "--no-ext-diff", "--find-renames"] + (["--cached"] if staged else [])
            out = self._ok(self._git(*args, "--", rel)).out
            if not out and not staged and self._untracked(rel):
                # A new file has nothing to compare with: show all of it as added.
                done = self._git("diff", "--no-ext-diff", "--no-index", "--", "/dev/null", rel)
                if done.code not in (0, 1):         # 1 = "there are differences"
                    raise GitCommandError(_message(done))
                out = done.out
            parsed = parse_diff(out, self._max_diff_lines)
            return Diff(rel, staged, parsed.binary, parsed.added, parsed.removed, parsed.truncated, parsed.hunks)

    def log(self, limit: int = 50) -> list[Commit]:
        with self._lock:
            self._repo()
            return self._log(max(1, min(limit, MAX_LOG)))

    def branches(self) -> Branches:
        with self._lock:
            self._repo()
            out = self._ok(self._git("for-each-ref", f"--format={BRANCH_FORMAT}", "refs/heads", "refs/remotes")).out
            branches = parse_branches(out)
            current = next((b.name for b in branches if b.current), None)
            return Branches(current, branches)

    # ------------------------------------------------------------------ changing
    def stage(self, paths: Iterable[str], staged: bool = True) -> Status:
        with self._lock:
            repo = self._repo()
            rels = [self._rel(p) for p in paths]
            if not rels:
                raise ValidationError("No files given")
            if staged:
                self._ok(self._git("add", "--all", "--", *rels))
            elif self._has_head():
                self._ok(self._git("restore", "--staged", "--", *rels))
            else:                                   # before the first commit there is nothing to restore from
                self._ok(self._git("rm", "--cached", "-r", "-q", "--ignore-unmatch", "--", *rels))
            return self._status(repo)

    def commit(self, message: str) -> Commit:
        with self._lock:
            repo = self._repo()
            message = message.strip()
            if not message:
                raise ValidationError("Write a commit message first")
            staged = [p for p in self._ok(self._git("diff", "--cached", "--name-only", "-z")).out.split("\0") if p]
            if not staged:
                raise NothingToCommitError()
            if repo.prefix and any(not p.startswith(repo.prefix) for p in staged):
                raise GitCommandError("Files outside this project are staged too. Commit them on the PC.")
            done = self._git("commit", "-q", "-F", "-", stdin=message + "\n", timeout=COMMIT_TIMEOUT)
            if not done.ok:
                text = _message(done)
                if "tell me who you are" in text.lower() or "user.email" in text:
                    raise GitCommandError("Git doesn't know your name yet. On the PC run: git config --global "
                                          'user.name "Your Name" and git config --global user.email you@example.com')
                raise GitCommandError(text)
            return self._log(1)[0]

    def push(self) -> PushResult:
        with self._lock:
            repo = self._repo()
            status = self._status(repo)
            if status.branch is None:
                raise GitCommandError("You're not on a branch. Switch to one before pushing.")
            if status.head is None:
                raise NothingToCommitError("Make a first commit before pushing.")
            remote = status.remote
            if remote is None:
                raise NoRemoteError()
            if status.upstream:
                merge = self._config(f"branch.{status.branch}.merge") or f"refs/heads/{status.branch}"
                args = ["push", "--porcelain", remote, f"HEAD:{merge}"]
                target = status.upstream
            else:                                   # first push of this branch: remember where it went
                args = ["push", "--porcelain", "--set-upstream", remote, "HEAD"]
                target = f"{remote}/{status.branch}"
            done = self._git(*args, timeout=NETWORK_TIMEOUT)
            if not done.ok:
                self._network_error(done, remote, target)
            url = self._config(f"remote.{remote}.url")
            head = self._log(1)[0]
            return PushResult(remote, target, status.ahead, head, commit_url(url, head.hash) if url else None)

    def pull(self) -> PullResult:
        with self._lock:
            repo = self._repo()
            status = self._status(repo)
            if status.branch is None:
                raise GitCommandError("You're not on a branch. Switch to one before pulling.")
            remote = status.remote
            if remote is None:
                raise NoRemoteError()
            before = self._head_oid()
            if status.upstream:
                args, target = ["pull", "--no-rebase", "--no-edit"], status.upstream
            else:
                args, target = ["pull", "--no-rebase", "--no-edit", remote, status.branch], f"{remote}/{status.branch}"
            done = self._git(*args, timeout=NETWORK_TIMEOUT)
            if not done.ok:
                text = _message(done)
                conflicted = sum(1 for c in self._status(repo).files if c.unstaged == "conflicted")
                if conflicted or "CONFLICT" in done.out:
                    raise MergeConflictError(max(conflicted, 1))
                if "couldn't find remote ref" in text:
                    raise GitCommandError(f"{status.branch} isn't on {remote} yet. Push it first.")
                if "would be overwritten" in text:
                    raise GitCommandError("Pulling would overwrite changes you haven't committed. Commit them first.")
                self._network_error(done, remote, target)
            after = self._head_oid()
            span = f"{before}..{after}" if before else after
            arrived = int(self._ok(self._git("rev-list", "--count", span)).out.strip() or 0) if after else 0
            return PullResult(target, arrived)

    def checkout(self, branch: str, create: bool = False) -> Status:
        with self._lock:
            repo = self._repo()
            branch = branch.strip()
            if not branch or branch.startswith("-") or not self._git("check-ref-format", "--branch", branch).ok:
                raise ValidationError("That isn't a valid branch name")
            if create:
                if self._ref_exists(f"refs/heads/{branch}"):
                    raise GitCommandError(f"A branch named {branch} already exists")
                args = ["switch", "--create", branch]
            elif self._ref_exists(f"refs/heads/{branch}"):
                args = ["switch", branch]
            elif self._ref_exists(f"refs/remotes/{branch}"):
                local = branch.split("/", 1)[1]
                # The remote branch of a local one with the same name: switch to that one.
                args = ["switch", local] if self._ref_exists(f"refs/heads/{local}") else ["switch", "--track", branch]
            else:
                raise NotFoundError(f"There's no branch called {branch}")
            done = self._git(*args)
            if not done.ok:
                text = _message(done)
                if "would be overwritten" in text:
                    raise GitCommandError("Switching would overwrite changes you haven't committed. Commit them first.")
                raise GitCommandError(text)
            return self._status(repo)

    # ------------------------------------------------------------------ helpers
    def _git(self, *args: str, timeout: float = LOCAL_TIMEOUT, stdin: str | None = None) -> GitResult:
        try:
            # Paths from the phone are file names, never patterns: "*.py" means a file called that.
            return self._cli.run("--literal-pathspecs", *args, timeout=timeout, stdin=stdin)
        except GitNotInstalled:
            raise GitMissingError() from None
        except GitTimedOut as exc:
            raise GitTimeoutError(exc.seconds) from None

    @staticmethod
    def _ok(done: GitResult) -> GitResult:
        if not done.ok:
            raise GitCommandError(_message(done))
        return done

    def _repo(self) -> _Repo:
        done = self._git("rev-parse", "--show-toplevel", "--show-prefix")
        if not done.ok:
            if "not a git repository" in done.err.lower():
                raise NotARepoError()
            raise GitCommandError(_message(done))
        top, _, prefix = done.out.partition("\n")
        return _Repo(name=top.strip().rstrip("/").rsplit("/", 1)[-1], prefix=prefix.strip())

    def _rel(self, path: str) -> str:
        """The phone's path, checked like any file path and kept project-relative
        (git runs in the project folder, so pathspecs are relative to it)."""
        return self._paths.relative(self._paths.resolve(path))

    def _status(self, repo: _Repo) -> Status:
        out = self._ok(self._git("status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all", "--", ".")).out
        head, files = parse_status(out, repo.prefix, self._listed)
        remote = self._remote(head)
        return Status(
            repo=repo.name,
            branch=head.branch,
            head=head.oid[:7] if head.oid else None,
            upstream=head.upstream,
            ahead=head.ahead if head.upstream or not head.oid else self._unpushed_count(),
            behind=head.behind,
            remote=remote,
            default=self._is_default(head.branch, remote),
            files=files,
        )

    def _listed(self, rel: str) -> bool:
        """Changes inside excluded folders (.idea, node_modules, ...) aren't shown, like in the file list."""
        return not any(part in self._paths.ignored_dirs for part in rel.split("/")[:-1])

    def _remote(self, head: StatusHeader) -> str | None:
        """The upstream's remote, else origin, else the only remote there is."""
        if head.upstream and head.branch:
            configured = self._config(f"branch.{head.branch}.remote")
            if configured and configured != ".":
                return configured
        remotes = self._ok(self._git("remote")).out.split()
        if "origin" in remotes:
            return "origin"
        return remotes[0] if remotes else None

    def _is_default(self, branch: str | None, remote: str | None) -> bool:
        if branch is None:
            return False
        if remote:
            done = self._git("symbolic-ref", "--quiet", "--short", f"refs/remotes/{remote}/HEAD")
            if done.ok:
                return done.out.strip() == f"{remote}/{branch}"
        return branch in DEFAULT_BRANCHES

    def _unpushed_count(self) -> int:
        done = self._git("rev-list", "--count", "HEAD", "--not", "--remotes")
        return int(done.out.strip() or 0) if done.ok else 0

    def _log(self, limit: int) -> list[Commit]:
        if not self._has_head():
            return []
        entries = parse_log(self._ok(self._git("log", f"--max-count={limit}", f"--format={LOG_FORMAT}")).out)
        unpushed = set(self._ok(self._git("rev-list", "HEAD", "--not", "--remotes")).out.split())
        me = (self._config("user.email") or "").lower()
        return [Commit(e.hash, e.short, e.subject, e.author, bool(me) and e.email.lower() == me, e.date,
                       pushed=e.hash not in unpushed) for e in entries]

    def _config(self, key: str) -> str | None:
        done = self._git("config", "--get", key)
        return (done.out.strip() or None) if done.ok else None

    def _has_head(self) -> bool:
        return self._git("rev-parse", "--verify", "--quiet", "HEAD").ok

    def _head_oid(self) -> str | None:
        done = self._git("rev-parse", "--verify", "--quiet", "HEAD")
        return done.out.strip() if done.ok else None

    def _ref_exists(self, ref: str) -> bool:
        return self._git("show-ref", "--verify", "--quiet", ref).ok

    def _untracked(self, rel: str) -> bool:
        return not self._git("ls-files", "--error-unmatch", "--", rel).ok and self._paths.resolve(rel).is_file()

    @staticmethod
    def _network_error(done: GitResult, remote: str, target: str) -> None:
        text = _message(done)
        if _REJECTED.search(done.out) or _REJECTED.search(done.err):
            raise PushRejectedError(target)
        if _AUTH.search(text):
            raise GitAuthError(remote)
        if _NETWORK.search(text):
            raise GitCommandError(f"Can't reach {remote}. Check the PC's internet connection.")
        raise GitCommandError(text)


def _message(done: GitResult) -> str:
    """Git's own explanation, without the "hint:" lines aimed at a terminal user."""
    lines = [line.strip() for line in (done.err or done.out).splitlines()]
    kept = [line.removeprefix("fatal: ").removeprefix("error: ") for line in lines
            if line and not line.startswith("hint:")]
    return " ".join(kept)[:500] or f"git failed (exit {done.code})"
