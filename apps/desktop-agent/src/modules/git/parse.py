"""
Reading git's output. Pure functions over the text git printed, so the formats are
tested without a repository. The service decides which commands produce them.
"""
from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import urlsplit

from modules.git.models import Branch, ChangeKind, Change, DiffLine, Hunk

# ------------------------------------------------------------------ status
# `git status --porcelain=v2 --branch -z`: https://git-scm.com/docs/git-status#_porcelain_format_version_2

_KINDS: dict[str, ChangeKind] = {"M": "modified", "T": "modified", "A": "added", "D": "deleted", "R": "renamed", "C": "added"}


@dataclass(frozen=True)
class StatusHeader:
    oid: str | None             # None before the first commit
    branch: str | None          # None when detached
    upstream: str | None
    ahead: int
    behind: int


def parse_status(out: str, prefix: str, keep: Callable[[str], bool]) -> tuple[StatusHeader, list[Change]]:
    """Header and changes. Paths are made project-relative by dropping `prefix`
    (the project's folder inside the repository, "" or ending in "/"); paths outside
    it, or that `keep` rejects, are left out."""
    head: dict[str, str] = {}
    changes: list[Change] = []
    tokens = iter(out.split("\0"))

    def local(path: str) -> str | None:
        if not path.startswith(prefix):
            return None
        rel = path[len(prefix):]
        return rel if rel and keep(rel) else None

    for token in tokens:
        if token.startswith("# "):
            key, _, value = token[2:].partition(" ")
            head[key] = value
            continue
        kind = token[:2]
        if kind == "1 ":
            fields = token.split(" ", 8)
            path, origin, xy = fields[8], None, fields[1]
        elif kind == "2 ":
            fields = token.split(" ", 9)
            path, origin, xy = fields[9], next(tokens, ""), fields[1]
        elif kind == "u ":
            path = local(token.split(" ", 10)[10])
            if path:
                changes.append(Change(path, staged=None, unstaged="conflicted"))
            continue
        elif kind == "? ":
            path = local(token[2:])
            if path:
                changes.append(Change(path, staged=None, unstaged="untracked"))
            continue
        else:                                   # "" after the last NUL, or "! " (ignored files)
            continue
        rel = local(path)
        if rel:
            changes.append(Change(rel, staged=_KINDS.get(xy[0]), unstaged=_KINDS.get(xy[1]),
                                  from_path=local(origin) if origin else None))

    oid = head.get("branch.oid")
    branch = head.get("branch.head")
    ahead, behind = 0, 0
    if "branch.ab" in head:                     # "+1 -2"
        a, b = head["branch.ab"].split()
        ahead, behind = int(a), -int(b)
    header = StatusHeader(
        oid=None if oid in (None, "(initial)") else oid,
        branch=None if branch in (None, "(detached)") else branch,
        upstream=head.get("branch.upstream"),
        ahead=ahead,
        behind=behind,
    )
    return header, sorted(changes, key=lambda c: c.path)


# ------------------------------------------------------------------ diff
_HUNK = re.compile(r"^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@")


@dataclass(frozen=True)
class ParsedDiff:
    binary: bool
    added: int
    removed: int
    truncated: bool
    hunks: list[Hunk]


def parse_diff(out: str, max_lines: int) -> ParsedDiff:
    """Unified diff of one file. Counts cover the whole diff; the hunks stop after
    `max_lines` lines (truncated)."""
    hunks: list[Hunk] = []
    lines: list[DiffLine] = []
    added = removed = shown = 0
    old = new = 0
    binary = truncated = False
    in_hunk = False
    for raw in out.split("\n"):
        line = raw.removesuffix("\r")       # the phone shows "\n" text, whatever the file uses
        match = _HUNK.match(line)
        if match:
            in_hunk = True
            old, new = int(match[1]), int(match[2])
            if shown < max_lines:
                lines = []
                hunks.append(Hunk(header=line, lines=lines))
            continue
        if not in_hunk:
            if line.startswith("Binary files ") or line == "GIT binary patch":
                binary = True
            continue
        mark, text = line[:1], line[1:]
        if mark == "+":
            added += 1
            entry = DiffLine("+", None, new, text)
            new += 1
        elif mark == "-":
            removed += 1
            entry = DiffLine("-", old, None, text)
            old += 1
        elif mark == " ":
            entry = DiffLine(" ", old, new, text)
            old += 1
            new += 1
        else:                               # "\ No newline at end of file", the next file's header
            if line.startswith("diff --git"):
                in_hunk = False
            continue
        if shown < max_lines:
            lines.append(entry)
            shown += 1
        else:
            truncated = True
    return ParsedDiff(binary, added, removed, truncated, hunks)


# ------------------------------------------------------------------ branches
SEP = "\x1f"
BRANCH_FORMAT = SEP.join(("%(refname)", "%(refname:short)", "%(upstream:short)",
                          "%(upstream:track,nobracket)", "%(committerdate:iso-strict)", "%(HEAD)"))


def _track(text: str) -> tuple[int, int]:
    """"ahead 3, behind 2", "behind 1", "gone" or ""."""
    ahead = re.search(r"ahead (\d+)", text)
    behind = re.search(r"behind (\d+)", text)
    return int(ahead[1]) if ahead else 0, int(behind[1]) if behind else 0


def parse_branches(out: str) -> list[Branch]:
    """Local branches (the current one first, then the most recently updated), then
    remote branches no local branch tracks or shares a name with."""
    local: list[Branch] = []
    remote: list[Branch] = []
    for row in out.splitlines():
        if not row:
            continue
        ref, name, upstream, track, date, head = row.split(SEP)
        if ref.startswith("refs/heads/"):
            ahead, behind = _track(track)
            local.append(Branch(name, current=head == "*", remote=False, upstream=upstream or None,
                                ahead=ahead, behind=behind, date=date))
        elif ref.startswith("refs/remotes/") and not ref.endswith("/HEAD") and "/" in name:
            remote.append(Branch(name, current=False, remote=True, upstream=None, ahead=0, behind=0, date=date))
    taken = {b.upstream for b in local} | {b.name for b in local}
    remote = [b for b in remote if b.name not in taken and b.name.split("/", 1)[1] not in taken]
    local.sort(key=lambda b: b.date, reverse=True)
    local.sort(key=lambda b: not b.current)
    remote.sort(key=lambda b: b.date, reverse=True)
    return local + remote


# ------------------------------------------------------------------ log
LOG_FORMAT = "%H%x1f%h%x1f%s%x1f%an%x1f%ae%x1f%aI%x1e"


@dataclass(frozen=True)
class LogEntry:
    hash: str
    short: str
    subject: str
    author: str
    email: str
    date: str


def parse_log(out: str) -> list[LogEntry]:
    entries = []
    for record in out.split("\x1e"):
        record = record.strip("\n")
        if record:
            entries.append(LogEntry(*record.split(SEP)))
    return entries


# ------------------------------------------------------------------ links
_COMMIT_PATH = {"github.com": "commit", "gitlab.com": "-/commit", "bitbucket.org": "commits"}
_SCP = re.compile(r"^(?:[^@/]+@)?([^:/]+):(?!//)(.+)$")      # git@github.com:owner/repo.git


def commit_url(remote_url: str, commit: str) -> str | None:
    """A web link to `commit` for a GitHub, GitLab or Bitbucket remote, else None.
    Never carries a user name or token that may be in the remote's URL."""
    remote_url = remote_url.strip()
    scp = _SCP.match(remote_url) if "://" not in remote_url else None
    if scp:
        host, path = scp[1], scp[2]
    else:
        parts = urlsplit(remote_url)
        if parts.scheme not in ("https", "http", "ssh", "git"):
            return None
        host, path = parts.hostname or "", parts.path
    host = host.lower()
    kind = _COMMIT_PATH.get(host)
    path = path.strip("/").removesuffix(".git")
    if not kind or path.count("/") < 1:
        return None
    return f"https://{host}/{path}/{kind}/{commit}"
