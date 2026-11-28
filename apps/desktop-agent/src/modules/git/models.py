"""What the git service returns. Field names follow the git section of PROTOCOL.md."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

ChangeKind = Literal["added", "modified", "deleted", "renamed", "untracked", "conflicted"]


@dataclass(frozen=True)
class Change:
    path: str                           # project-relative
    staged: ChangeKind | None
    unstaged: ChangeKind | None
    from_path: str | None = None        # the old path of a rename


@dataclass(frozen=True)
class Status:
    repo: str                           # repository folder name
    branch: str | None                  # None when detached
    head: str | None                    # short hash; None before the first commit
    upstream: str | None                # e.g. "origin/main"
    ahead: int
    behind: int
    remote: str | None
    default: bool                       # the branch is the remote's default branch
    files: list[Change] = field(default_factory=list)


@dataclass(frozen=True)
class DiffLine:
    kind: Literal[" ", "+", "-"]
    old: int | None
    new: int | None
    text: str


@dataclass(frozen=True)
class Hunk:
    header: str
    lines: list[DiffLine]


@dataclass(frozen=True)
class Diff:
    path: str
    staged: bool
    binary: bool
    added: int
    removed: int
    truncated: bool
    hunks: list[Hunk]


@dataclass(frozen=True)
class Commit:
    hash: str
    short: str
    subject: str
    author: str
    mine: bool
    date: str                           # ISO 8601
    pushed: bool


@dataclass(frozen=True)
class Branch:
    name: str
    current: bool
    remote: bool                        # only on the remote, e.g. "origin/dev"
    upstream: str | None
    ahead: int
    behind: int
    date: str


@dataclass(frozen=True)
class Branches:
    current: str | None
    branches: list[Branch]


@dataclass(frozen=True)
class PushResult:
    remote: str
    target: str                         # e.g. "origin/main"
    commits: int
    head: Commit
    url: str | None


@dataclass(frozen=True)
class PullResult:
    target: str
    commits: int
