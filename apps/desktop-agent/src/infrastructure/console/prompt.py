"""
Asks a question in the terminal the agent runs in and waits for a typed answer, while the
server keeps running. Used for approvals until the agent has windows of its own (Phase 5).

One reader thread owns stdin for the agent's whole life: a thread blocked in readline()
can't be cancelled, so a question that timed out must not leave one behind that would
swallow the answer to the next question.
"""
from __future__ import annotations

import queue
import threading
from typing import TextIO

POLL = 0.2      # seconds between checks for a cancelled question


class ConsolePrompt:
    def __init__(self, stdin: TextIO, stdout: TextIO):
        self._stdin = stdin
        self._stdout = stdout
        self._lines: queue.Queue[str | None] = queue.Queue()
        self._reader: threading.Thread | None = None
        self._closed = False
        self._lock = threading.Lock()

    @property
    def interactive(self) -> bool:
        """Someone could be there to answer: stdin is a terminal that hasn't been closed."""
        try:
            return not self._closed and self._stdin.isatty()
        except (ValueError, OSError):
            return False

    def ask(self, question: str, timeout: float, cancel: threading.Event | None = None) -> str | None:
        """Print `question` and return the next line typed, stripped. None on timeout, cancel or end of input.

        Blocks: call it from a worker thread. Lines typed before the question are ignored.
        """
        with self._lock:                    # one question at a time
            self._start_reader()
            while not self._lines.empty():  # stray Enter presses from before
                if self._lines.get_nowait() is None:
                    self._closed = True
            if self._closed:
                return None
            self._write(question)
            waited = 0.0
            while waited < timeout:
                if cancel is not None and cancel.is_set():
                    self._write("\n  (cancelled on the phone)\n")
                    return None
                try:
                    line = self._lines.get(timeout=POLL)
                except queue.Empty:
                    waited += POLL
                    continue
                if line is None:
                    self._closed = True
                    return None
                return line.strip()
            self._write("\n  (no answer, denied)\n")
            return None

    def say(self, text: str) -> None:
        self._write(text)

    def _write(self, text: str) -> None:
        try:
            self._stdout.write(text)
            self._stdout.flush()
        except (OSError, ValueError, UnicodeEncodeError):
            pass

    def _start_reader(self) -> None:
        if self._reader is None:
            self._reader = threading.Thread(target=self._read, name="console-prompt", daemon=True)
            self._reader.start()

    def _read(self) -> None:
        while True:
            try:
                line = self._stdin.readline()
            except (OSError, ValueError):
                line = ""
            if not line:                    # end of input: nobody will ever answer
                self._lines.put(None)
                return
            self._lines.put(line)
