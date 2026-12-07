"""
Runs one program on the PC and streams what it prints. Always an argument list, never a
shell, so nothing in an argument can start a second program.

Output and the exit are reported through callbacks, from background threads: the caller
decides how to get them back onto its own thread or event loop. This layer only runs the
program; modules/terminal decides what may run.
"""
from __future__ import annotations

import codecs
import os
import shutil
import signal
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path

WINDOWS = sys.platform == "win32"

# Its own process group, so the agent's Ctrl+C doesn't reach it (and stop can end the whole
# group), and no console window flashing up on the PC.
_FLAGS = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW if WINDOWS else 0

CHUNK = 4096
GRACE = 3.0             # seconds a stopped program gets to exit before it is killed (POSIX)
DRAIN = 2.0             # seconds to wait for the last output after the program exited

OnOutput = Callable[[str], None]
OnExit = Callable[["Exit"], None]


class LaunchFailed(Exception):
    """The program couldn't be started (not found, not executable, bad folder)."""


@dataclass(frozen=True)
class Exit:
    #: Exit code; None when it was stopped or timed out.
    code: int | None
    #: "exited", "stopped" or "timeout".
    reason: str
    #: Seconds from start to exit.
    duration: float


def which(name: str, env: Mapping[str, str]) -> str | None:
    """Full path of `name` on env's PATH (with PATHEXT on Windows), or None."""
    return shutil.which(name, path=env.get("PATH") or env.get("Path"))


class Process:
    """One running program. Create with `start()`."""

    def __init__(self, popen: subprocess.Popen[bytes], timeout: float, on_output: OnOutput, on_exit: OnExit):
        self._popen = popen
        self._timeout = timeout
        self._on_output = on_output
        self._on_exit = on_exit
        self._started = time.monotonic()
        self._lock = threading.Lock()
        self._stopping: str | None = None       # "stopped" or "timeout" once we end it
        self._finished = threading.Event()
        self._reader = threading.Thread(target=self._read, name=f"run-out-{popen.pid}", daemon=True)
        self._waiter = threading.Thread(target=self._wait, name=f"run-wait-{popen.pid}", daemon=True)
        self._reader.start()
        self._waiter.start()

    @property
    def pid(self) -> int:
        return self._popen.pid

    @property
    def running(self) -> bool:
        return not self._finished.is_set()

    def stop(self) -> None:
        """End the program and everything it started. Safe to call more than once or after it exited."""
        self._end("stopped")

    def wait(self, timeout: float | None = None) -> bool:
        """Block until the exit was reported. For tests and shutdown."""
        return self._finished.wait(timeout)

    # ------------------------------------------------------------------ threads
    def _read(self) -> None:
        decode = codecs.getincrementaldecoder("utf-8")("replace")
        out = self._popen.stdout
        assert out is not None
        try:
            while chunk := out.read(CHUNK):       # unbuffered: returns whatever is there
                text = decode.decode(chunk)
                if text:
                    self._emit(text)
        except (OSError, ValueError):             # the pipe was closed under us
            pass
        finally:
            out.close()
        tail = decode.decode(b"", final=True)
        if tail:
            self._emit(tail)

    def _emit(self, text: str) -> None:
        if not self._finished.is_set():           # nothing after the exit was reported
            self._on_output(text)

    def _wait(self) -> None:
        try:
            code = self._popen.wait(timeout=self._timeout)
        except subprocess.TimeoutExpired:
            self._end("timeout")
            code = self._popen.wait()
        # A program can exit while something it started still holds the pipe open: don't wait
        # for that forever.
        self._reader.join(DRAIN)
        with self._lock:
            reason = self._stopping or "exited"
        duration = time.monotonic() - self._started
        self._finished.set()
        self._on_exit(Exit(code if reason == "exited" else None, reason, duration))

    # ------------------------------------------------------------------ stopping
    def _end(self, reason: str) -> None:
        with self._lock:
            if self._stopping or self._popen.poll() is not None:
                return
            self._stopping = reason
        _kill_tree(self._popen)


def _kill_tree(popen: subprocess.Popen[bytes]) -> None:
    if WINDOWS:
        # taskkill /T also ends child processes, e.g. node under npm or a server's workers.
        try:
            subprocess.run(
                ["taskkill", "/PID", str(popen.pid), "/T", "/F"],
                stdin=subprocess.DEVNULL, capture_output=True, timeout=10, creationflags=subprocess.CREATE_NO_WINDOW,
            )
        except (OSError, subprocess.TimeoutExpired):
            pass
        if popen.poll() is None:
            popen.kill()
        return
    try:
        os.killpg(popen.pid, signal.SIGTERM)       # the group start_new_session made
    except ProcessLookupError:
        return
    try:
        popen.wait(GRACE)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(popen.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass


def start(
    argv: Sequence[str],
    *,
    cwd: Path,
    env: Mapping[str, str],
    timeout: float,
    on_output: OnOutput,
    on_exit: OnExit,
) -> Process:
    """Start `argv` in `cwd`. argv[0] must be a full path (see `which`). Raises LaunchFailed."""
    if not argv:
        raise LaunchFailed("Nothing to run")
    try:
        popen = subprocess.Popen(
            list(argv),
            cwd=cwd,
            env=dict(env),
            stdin=subprocess.DEVNULL,           # nobody can type into it from the phone
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,           # one stream, in the order it was printed
            bufsize=0,
            creationflags=_FLAGS,
            start_new_session=not WINDOWS,
        )
    except OSError as exc:
        raise LaunchFailed(exc.strerror or str(exc)) from exc
    return Process(popen, timeout, on_output, on_exit)


@dataclass(frozen=True)
class Captured:
    #: Exit code; None when it ran out of time and was stopped.
    code: int | None
    #: stdout and stderr together, decoded as UTF-8 (bad bytes replaced).
    output: str


def capture(
    argv: Sequence[str],
    *,
    cwd: Path,
    env: Mapping[str, str],
    stdin: bytes,
    timeout: float,
) -> Captured:
    """Run `argv` to the end with `stdin` as its input and return what it printed: for short
    jobs that answer once, like a compiler checking a file. Raises LaunchFailed."""
    if not argv:
        raise LaunchFailed("Nothing to run")
    try:
        popen = subprocess.Popen(
            list(argv),
            cwd=cwd,
            env=dict(env),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            creationflags=_FLAGS,
            start_new_session=not WINDOWS,
        )
    except OSError as exc:
        raise LaunchFailed(exc.strerror or str(exc)) from exc
    try:
        out, _ = popen.communicate(stdin, timeout=timeout)
    except subprocess.TimeoutExpired:
        _kill_tree(popen)                       # a compiler starts helpers (cc1plus): end them too
        out, _ = popen.communicate()
        return Captured(None, out.decode("utf-8", "replace"))
    return Captured(popen.returncode, out.decode("utf-8", "replace"))
