"""The process runner with real programs: this Python, started with -c."""
from __future__ import annotations

import os
import sys
import threading
import time
import unittest
from pathlib import Path

from infrastructure.process import runner

ENV = {**os.environ, "PYTHONUNBUFFERED": "1", "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"}


class Collected:
    def __init__(self) -> None:
        self.chunks: list[str] = []
        self.exit: runner.Exit | None = None
        self.done = threading.Event()

    def output(self, text: str) -> None:
        self.chunks.append(text)

    def exited(self, done: runner.Exit) -> None:
        self.exit = done
        self.done.set()

    @property
    def text(self) -> str:
        return "".join(self.chunks).replace("\r\n", "\n")


def run(code: str, *, timeout: float = 30.0) -> tuple[runner.Process, Collected]:
    got = Collected()
    process = runner.start([sys.executable, "-c", code], cwd=Path.cwd(), env=ENV, timeout=timeout,
                           on_output=got.output, on_exit=got.exited)
    return process, got


class RunnerTest(unittest.TestCase):
    def test_output_in_order_and_the_exit_code(self) -> None:
        process, got = run("import sys\nprint('out')\nprint('err', file=sys.stderr)\nprint('é ✓')\nsys.exit(4)")
        self.assertTrue(got.done.wait(20))
        self.assertEqual(got.text, "out\nerr\né ✓\n")
        assert got.exit is not None
        self.assertEqual((got.exit.code, got.exit.reason), (4, "exited"))
        self.assertGreater(got.exit.duration, 0)
        self.assertFalse(process.running)

    def test_a_character_split_across_reads_stays_whole(self) -> None:
        code = (
            "import os, time\n"
            "os.write(1, '✓'.encode()[:1]); time.sleep(0.3)\n"
            "os.write(1, '✓'.encode()[1:] + b'\\n')\n"
        )
        _, got = run(code)
        self.assertTrue(got.done.wait(20))
        self.assertEqual(got.text, "✓\n")

    def test_output_streams_before_the_end(self) -> None:
        process, got = run("import time\nprint('first', flush=True)\ntime.sleep(30)")
        deadline = time.monotonic() + 15
        while "first" not in got.text:
            self.assertLess(time.monotonic(), deadline, "no output while it runs")
            time.sleep(0.02)
        self.assertTrue(process.running)
        process.stop()
        self.assertTrue(got.done.wait(20))

    def test_stop_ends_its_children_too(self) -> None:
        code = (
            "import subprocess, sys, time\n"
            "child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])\n"
            "print(child.pid, flush=True)\n"
            "time.sleep(60)\n"
        )
        process, got = run(code)
        deadline = time.monotonic() + 15
        while not got.text.strip():
            self.assertLess(time.monotonic(), deadline)
            time.sleep(0.02)
        child = int(got.text.split()[0])
        started = time.monotonic()
        process.stop()
        process.stop()                                         # twice is harmless
        self.assertTrue(got.done.wait(20))
        assert got.exit is not None
        self.assertEqual((got.exit.code, got.exit.reason), (None, "stopped"))
        self.assertLess(time.monotonic() - started, 10)        # the child didn't hold the pipe open
        deadline = time.monotonic() + 10
        while _alive(child):
            self.assertLess(time.monotonic(), deadline, "the child kept running")
            time.sleep(0.1)

    def test_time_limit(self) -> None:
        _, got = run("import time\ntime.sleep(60)", timeout=0.5)
        self.assertTrue(got.done.wait(20))
        assert got.exit is not None
        self.assertEqual((got.exit.code, got.exit.reason), (None, "timeout"))

    def test_stop_after_the_exit_changes_nothing(self) -> None:
        process, got = run("pass")
        self.assertTrue(got.done.wait(20))
        process.stop()
        assert got.exit is not None
        self.assertEqual(got.exit.reason, "exited")

    def test_a_program_that_doesnt_exist(self) -> None:
        with self.assertRaises(runner.LaunchFailed):
            runner.start([str(Path.cwd() / "no-such-program")], cwd=Path.cwd(), env=ENV, timeout=1,
                         on_output=print, on_exit=print)
        with self.assertRaises(runner.LaunchFailed):
            runner.start([sys.executable], cwd=Path.cwd() / "no-such-folder", env=ENV, timeout=1,
                         on_output=print, on_exit=print)

    def test_which(self) -> None:
        folder = Path(sys.executable).parent
        self.assertIsNotNone(runner.which(Path(sys.executable).stem, {"PATH": str(folder)}))
        self.assertIsNone(runner.which("no-such-program-tether", {"PATH": str(folder)}))


def _alive(pid: int) -> bool:
    if sys.platform == "win32":
        import subprocess
        out = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True,
                             creationflags=subprocess.CREATE_NO_WINDOW).stdout
        return str(pid) in out
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    try:                                                     # a zombie waiting for its parent is gone too
        with open(f"/proc/{pid}/stat") as stat:
            return stat.read().split()[2] != "Z"
    except OSError:
        return True


if __name__ == "__main__":
    unittest.main()
