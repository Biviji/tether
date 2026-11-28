"""
Requests and replies of /api/git (the git section of packages/protocol/PROTOCOL.md
and openapi.yaml). Replies are built from the git service's models.
"""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, StrictBool, StrictStr, model_serializer

from modules.git import models

Kind = Literal["added", "modified", "deleted", "renamed", "untracked", "conflicted"]


# ------------------------------------------------------------------ requests
class StageRequest(BaseModel):
    paths: list[StrictStr] = Field(min_length=1, max_length=5000)
    staged: StrictBool = True


class CommitRequest(BaseModel):
    message: StrictStr = Field(min_length=1, max_length=10_000)


class CheckoutRequest(BaseModel):
    branch: StrictStr = Field(min_length=1, max_length=250)
    create: StrictBool = False


# ------------------------------------------------------------------ replies
class ChangeOut(BaseModel):
    path: str
    staged: Kind | None
    unstaged: Kind | None
    from_path: str | None = None

    @model_serializer(mode="wrap")
    def _with_from(self, handler: Any) -> dict[str, Any]:
        # "from" is a Python keyword, and is only there for a rename.
        data = handler(self)
        origin = data.pop("from_path", None)
        if origin is not None:
            data["from"] = origin
        return data


class StatusOut(BaseModel):
    repo: str
    branch: str | None
    head: str | None
    upstream: str | None
    ahead: int
    behind: int
    remote: str | None
    default: bool
    files: list[ChangeOut]

    @classmethod
    def of(cls, status: models.Status) -> StatusOut:
        return cls(
            repo=status.repo, branch=status.branch, head=status.head, upstream=status.upstream,
            ahead=status.ahead, behind=status.behind, remote=status.remote, default=status.default,
            files=[ChangeOut(path=c.path, staged=c.staged, unstaged=c.unstaged, from_path=c.from_path)
                   for c in status.files],
        )


class DiffLineOut(BaseModel):
    kind: Literal[" ", "+", "-"]
    old: int | None
    new: int | None
    text: str


class HunkOut(BaseModel):
    header: str
    lines: list[DiffLineOut]


class DiffOut(BaseModel):
    path: str
    staged: bool
    binary: bool
    added: int
    removed: int
    truncated: bool
    hunks: list[HunkOut]

    @classmethod
    def of(cls, diff: models.Diff) -> DiffOut:
        return cls(
            path=diff.path, staged=diff.staged, binary=diff.binary, added=diff.added, removed=diff.removed,
            truncated=diff.truncated,
            hunks=[HunkOut(header=h.header, lines=[DiffLineOut(kind=ln.kind, old=ln.old, new=ln.new, text=ln.text)
                                                   for ln in h.lines]) for h in diff.hunks],
        )


class CommitOut(BaseModel):
    hash: str
    short: str
    subject: str
    author: str
    mine: bool
    date: str
    pushed: bool

    @classmethod
    def of(cls, commit: models.Commit) -> CommitOut:
        return cls(hash=commit.hash, short=commit.short, subject=commit.subject, author=commit.author,
                   mine=commit.mine, date=commit.date, pushed=commit.pushed)


class LogOut(BaseModel):
    commits: list[CommitOut]


class BranchOut(BaseModel):
    name: str
    current: bool
    remote: bool
    upstream: str | None
    ahead: int
    behind: int
    date: str


class BranchesOut(BaseModel):
    current: str | None
    branches: list[BranchOut]

    @classmethod
    def of(cls, branches: models.Branches) -> BranchesOut:
        return cls(current=branches.current, branches=[
            BranchOut(name=b.name, current=b.current, remote=b.remote, upstream=b.upstream,
                      ahead=b.ahead, behind=b.behind, date=b.date) for b in branches.branches])


class PushOut(BaseModel):
    remote: str
    target: str
    commits: int
    head: CommitOut
    url: str | None


class PullOut(BaseModel):
    target: str
    commits: int
