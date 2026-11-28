"""
Runs the PC's own `git`, so pushes use whatever credentials the user already set up
(credential manager, SSH keys). Always an argument list, never a shell string, so
nothing the phone sends can become a second command.

This layer only runs git and hands back what it printed; modules/git decides what
the output and exit codes mean.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

DEFAULT_TIMEOUT = 15.0          # seconds; local commands finish far sooner

# Settings for every call, whatever the user's config says: output the service can parse,
# and no pager or colour codes.
CONFIG = ("-c", "core.quotepath=off", "-c", "color.ui=never", "-c", "core.pager=cat")

_ENV = {
    "GIT_TERMINAL_PROMPT": "0",     # no one is at the PC's terminal: fail instead of waiting for a password
    "GIT_OPTIONAL_LOCKS": "0",      # status must not take the index lock PyCharm's git may want
    "LC_ALL": "C",                  # English messages, which the service matches on
    "LANGUAGE": "C",
}

# No console window flashing up on the PC for every call.
_FLAGS = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0


class GitNotInstalled(Exception):
    """There is no `git` on the PATH."""


class GitTimedOut(Exception):
    def __init__(self, args: tuple[str, ...], seconds: float):
        super().__init__(f"git {' '.join(args[:1])} took longer than {seconds:g}s")
        self.seconds = seconds


@dataclass(frozen=True)
class GitResult:
    code: int
    out: str
    err: str

    @property
    def ok(self) -> bool:
        return self.code == 0


class GitCli:
    def __init__(self, cwd: Path, executable: str | None = None, env: Mapping[str, str] | None = None):
        self.cwd = cwd
        self.executable = executable if executable is not None else shutil.which("git")
        self._env = {**(os.environ if env is None else env), **_ENV}

    @property
    def installed(self) -> bool:
        return self.executable is not None

    def run(self, *args: str, timeout: float = DEFAULT_TIMEOUT, stdin: str | None = None) -> GitResult:
        """Run `git <args>` in the project folder. A failing exit code is returned, not raised."""
        if self.executable is None:
            raise GitNotInstalled()
        try:
            done = subprocess.run(
                [self.executable, *CONFIG, *args],
                cwd=self.cwd,
                env=self._env,
                input=stdin,
                stdin=None if stdin is not None else subprocess.DEVNULL,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout,
                creationflags=_FLAGS,
            )
        except subprocess.TimeoutExpired:
            raise GitTimedOut(args, timeout) from None
        except FileNotFoundError:            # uninstalled since the agent started
            raise GitNotInstalled() from None
        return GitResult(done.returncode, done.stdout, done.stderr)
