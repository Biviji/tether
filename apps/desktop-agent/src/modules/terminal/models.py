"""What the terminal service works with: a request from the phone, and a run it remembers."""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import TYPE_CHECKING, Literal

if TYPE_CHECKING:
    from infrastructure.process.runner import Process

Kind = Literal["file", "tests", "command"]
State = Literal["waiting", "running", "done"]
Reason = Literal["exited", "stopped", "timeout", "denied", "blocked", "failed"]


@dataclass(frozen=True)
class RunRequest:
    id: str
    kind: Kind
    path: str | None = None
    command: str | None = None
    cwd: str | None = None


@dataclass(frozen=True)
class Step:
    """One program a plan runs before its main one, e.g. the compiler."""
    tokens: tuple[str, ...]
    argv: tuple[str, ...]


@dataclass(frozen=True)
class Plan:
    """A request turned into exactly what would run."""
    #: Tokens as the user would type them, e.g. ("python", "agent.py"). Rules match on these.
    tokens: tuple[str, ...]
    #: The same with argv[0] resolved to a full path: what actually runs.
    argv: tuple[str, ...]
    cwd: Path
    #: Project-relative folder, "." for the project root.
    cwd_label: str
    #: Programs that must exit with 0 first, in order: compiling the file before running it.
    before: tuple[Step, ...] = ()
    #: Tether's own way to run a project file (Run file), not a typed command: it runs without
    #: asking, like `python <file>.py` always has. Block rules still count.
    builtin: bool = False

    @property
    def steps(self) -> tuple[Step, ...]:
        return (*self.before, Step(self.tokens, self.argv))

    @property
    def command(self) -> str:
        return " && ".join(join_command(step.tokens) for step in self.steps)


@dataclass
class Run:
    id: str
    kind: Kind
    command: str
    cwd: str
    state: State = "waiting"
    started: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat(timespec="seconds"))
    reason: Reason | None = None
    code: int | None = None
    duration: float | None = None
    #: The last OUTPUT_LIMIT characters of output.
    output: str = ""
    #: How many characters were printed in all; `at` of the next chunk.
    printed: int = 0
    began: float = field(default_factory=time.monotonic)
    process: Process | None = None

    @property
    def output_at(self) -> int:
        """How many characters came before `output`."""
        return self.printed - len(self.output)


def join_command(tokens: tuple[str, ...] | list[str]) -> str:
    """The tokens as one command line, quoting those with spaces, so it splits back the same."""
    def quote(token: str) -> str:
        if token and not any(c.isspace() or c in "\"'" for c in token):
            return token
        return f"'{token}'" if '"' in token else f'"{token}"'
    return " ".join(quote(t) for t in tokens)
