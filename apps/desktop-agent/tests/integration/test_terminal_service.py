"""The terminal service with real programs (this Python), and a scripted person at the PC."""
from __future__ import annotations

import asyncio
import os
import shutil
import sys
import threading
import time
import unittest
from pathlib import Path

from infrastructure.filesystem.path_validator import PathValidator
from infrastructure.process import runner
from modules.terminal import service as terminal_service
from modules.terminal.approval import Answer, Approval, ApprovalRequest
from modules.terminal.commands import Planner
from modules.terminal.models import Plan, RunRequest, Step
from modules.terminal.rules import Rules, SavedRules
from modules.terminal.service import TerminalService
from tests.helpers import TempProjectCase


class ThisPython(Planner):
    """`python` is the Python running the tests, whatever the PC has on its PATH."""

    def program(self, name: str) -> str:
        return sys.executable if name in ("python", "py") else super().program(name)


class ScriptedApprover:
    """Answers like the person at the PC would, after `delay` seconds."""

    def __init__(self, answer: Answer = Answer.ONCE, delay: float = 0.0):
        self.answer = answer
        self.delay = delay
        self.asked: list[ApprovalRequest] = []

    async def ask(self, request: ApprovalRequest, cancel: threading.Event) -> Approval:
        self.asked.append(request)
        waited = 0.0
        while waited < self.delay and not cancel.is_set():
            await asyncio.sleep(0.02)
            waited += 0.02
        if self.answer is Answer.DENY:
            return Approval(Answer.DENY, "Denied on the PC")
        return Approval(self.answer)


class TerminalCase(TempProjectCase):
    def setUp(self) -> None:
        super().setUp()
        self.rules_file = self.root.parent / f"{self.root.name}-rules.json"
        self.addCleanup(lambda: self.rules_file.unlink(missing_ok=True))
        self.approver = ScriptedApprover()
        self.events: list[dict] = []
        self.loop = asyncio.new_event_loop()
        self.addCleanup(self.loop.close)

    def service(self, *, timeout: float = 30.0) -> TerminalService:
        paths = PathValidator(self.root, self.settings.ignored_dirs)

        def in_project(path: Path) -> bool:
            try:
                paths.resolve(os.path.relpath(path, self.root))
                return True
            except Exception:
                return False

        svc = TerminalService(ThisPython(paths), Rules(SavedRules(self.rules_file, self.root), in_project),
                              self.approver, timeout=timeout)
        svc.subscribe(self.events.append)
        self.addCleanup(svc.stop_all)
        return svc

    def run_loop(self, coro):
        return self.loop.run_until_complete(coro)

    async def until(self, check, seconds: float = 15.0) -> None:
        end = time.monotonic() + seconds
        while not check():
            if time.monotonic() > end:
                raise AssertionError(f"timed out; events: {self.events}")
            await asyncio.sleep(0.02)

    def of(self, kind: str) -> list[dict]:
        return [e for e in self.events if e["type"] == kind]

    def exited(self) -> bool:
        return bool(self.of("run.exit"))

    def output(self) -> str:
        return "".join(e["data"] for e in self.of("run.output"))


class RunTest(TerminalCase):
    def test_runs_a_file_and_streams_its_output(self) -> None:
        self.make_file("solve.py", "import sys\nprint('héllo')\nprint('oops', file=sys.stderr)\nsys.exit(3)\n")
        svc = self.service()

        async def go() -> None:
            self.assertIsNone(await svc.start(RunRequest(id="r1", kind="file", path="solve.py")))
            await self.until(self.exited)
        self.run_loop(go())

        types = [e["type"] for e in self.events]
        self.assertEqual(types[0], "run.start")                      # allowed: no approval
        self.assertEqual(types[-1], "run.exit")
        self.assertEqual(self.events[0]["command"], "python solve.py")
        self.assertEqual(self.output().replace("\r\n", "\n"), "héllo\noops\n")
        at = 0
        for chunk in self.of("run.output"):                          # offsets add up
            self.assertEqual(chunk["at"], at)
            at += len(chunk["data"])
        done = self.of("run.exit")[0]
        self.assertEqual((done["reason"], done["code"]), ("exited", 3))
        self.assertGreater(done["duration"], 0)
        run = svc.get("r1")
        assert run is not None
        self.assertEqual((run.state, run.reason, run.code, run.output_at), ("done", "exited", 3, 0))
        self.assertEqual(run.output, self.output())
        self.assertIsNone(svc.active)
        self.assertEqual(self.approver.asked, [])

    def test_one_run_at_a_time(self) -> None:
        svc = self.service()

        async def go() -> None:
            await svc.start(RunRequest(id="slow", kind="command", command="python -m unittest -h"))
            refused = await svc.start(RunRequest(id="second", kind="command", command="python -m pytest -q"))
            assert refused is not None
            self.assertEqual((refused["type"], refused["reason"], refused["error"]), ("run.exit", "failed", "busy"))
            again = await svc.start(RunRequest(id="slow", kind="tests"))
            assert again is not None
            self.assertEqual(again["error"], "invalid")                # ids are never reused
            await self.until(self.exited)
        self.run_loop(go())
        self.assertIsNone(svc.get("second"))                         # refused starts aren't history

    def test_stop_ends_the_program_and_its_children(self) -> None:
        self.make_file("server.py", (
            "import subprocess, sys, time\n"
            "subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])\n"
            "print('listening', flush=True)\n"
            "time.sleep(60)\n"
        ))
        svc = self.service()

        async def go() -> None:
            await svc.start(RunRequest(id="srv", kind="file", path="server.py"))
            await self.until(lambda: "listening" in self.output())
            svc.stop("srv")
            svc.stop("srv")                                          # twice is fine
            await self.until(self.exited)
        started = time.monotonic()
        self.run_loop(go())
        self.assertLess(time.monotonic() - started, 15)
        done = self.of("run.exit")[0]
        self.assertEqual((done["reason"], done["code"]), ("stopped", None))
        svc.stop("srv")                                              # over: ignored
        self.assertEqual(len(self.of("run.exit")), 1)

    def test_time_limit(self) -> None:
        self.make_file("forever.py", "import time\nprint('tick', flush=True)\ntime.sleep(60)\n")
        svc = self.service(timeout=1.0)

        async def go() -> None:
            await svc.start(RunRequest(id="t", kind="file", path="forever.py"))
            await self.until(self.exited)
        self.run_loop(go())
        self.assertEqual(self.of("run.exit")[0]["reason"], "timeout")

    def test_a_missing_program(self) -> None:
        svc = self.service()
        refused = self.run_loop(svc.start(RunRequest(id="x", kind="command", command="no-such-program-tether --v")))
        assert refused is not None
        self.assertEqual((refused["reason"], refused["error"]), ("failed", "not_found"))
        self.assertIn("isn't installed", refused["message"])
        self.assertEqual(self.events, [])                            # only the asking phone hears of it

    def test_blocked(self) -> None:
        svc = self.service()
        refused = self.run_loop(svc.start(RunRequest(id="b", kind="command", command="python -c 1")))
        self.assertIsNone(refused)                                   # asks, it is not blocked
        self.run_loop(self.until(self.exited))
        refused = self.run_loop(svc.start(RunRequest(id="c", kind="command", command="shutdown /s")))
        assert refused is not None
        self.assertEqual(refused["reason"], "blocked")
        self.assertNotIn("error", refused)

    def test_output_is_capped_for_history(self) -> None:
        self.make_file("loud.py", "print('x' * 250_000)\n")
        svc = self.service()

        async def go() -> None:
            await svc.start(RunRequest(id="loud", kind="file", path="loud.py"))
            await self.until(self.exited)
        self.run_loop(go())
        run = svc.get("loud")
        assert run is not None
        self.assertEqual(len(run.output), terminal_service.OUTPUT_LIMIT)
        self.assertEqual(run.output_at + len(run.output), run.printed)
        self.assertGreater(run.printed, 250_000)

    def test_history_is_newest_first_and_bounded(self) -> None:
        svc = self.service()

        async def go() -> None:
            for i in range(terminal_service.MAX_HISTORY + 3):
                self.events.clear()
                await svc.start(RunRequest(id=f"r{i}", kind="command", command="python -m unittest -h"))
                await self.until(self.exited)
        self.run_loop(go())
        runs = svc.history()
        self.assertEqual(len(runs), terminal_service.MAX_HISTORY)
        self.assertEqual(runs[0].id, f"r{terminal_service.MAX_HISTORY + 2}")
        self.assertIsNone(svc.get("r0"))


class ApprovalTest(TerminalCase):
    def test_asks_and_runs_once_allowed(self) -> None:
        svc = self.service()

        async def go() -> None:
            await svc.start(RunRequest(id="a", kind="command", command="python -c \"print('hi')\""), client="10.0.0.5")
            await self.until(self.exited)
        self.run_loop(go())
        self.assertEqual([e["type"] for e in self.events][:2], ["run.approval", "run.start"])
        self.assertEqual(self.events[0]["command"], "python -c \"print('hi')\"")
        asked = self.approver.asked[0]
        self.assertEqual((asked.client, asked.folder, asked.can_remember), ("10.0.0.5", str(self.root), True))
        self.assertIn("hi", self.output())
        self.assertFalse(self.rules_file.exists())                   # once: nothing remembered

    def test_always_remembers_it(self) -> None:
        self.approver.answer = Answer.ALWAYS
        svc = self.service()

        async def go(run_id: str) -> None:
            self.events.clear()
            await svc.start(RunRequest(id=run_id, kind="command", command="python -c pass"))
            await self.until(self.exited)
        self.run_loop(go("first"))
        self.run_loop(go("second"))
        self.assertEqual(len(self.approver.asked), 1)                # the second ran without asking
        self.assertEqual(self.events[0]["type"], "run.start")

    def test_denied(self) -> None:
        self.approver.answer = Answer.DENY
        svc = self.service()
        self.run_loop(svc.start(RunRequest(id="d", kind="command", command="python -c 1")))
        self.assertEqual([e["type"] for e in self.events], ["run.approval", "run.exit"])
        done = self.events[1]
        self.assertEqual((done["reason"], done["message"], done["code"]), ("denied", "Denied on the PC", None))
        run = svc.get("d")
        assert run is not None
        self.assertEqual((run.state, run.reason), ("done", "denied"))
        self.assertIsNone(svc.active)

    def test_stopped_while_waiting(self) -> None:
        self.approver.delay = 10
        svc = self.service()

        async def go() -> None:
            task = asyncio.ensure_future(svc.start(RunRequest(id="w", kind="command", command="python -c 1")))
            await self.until(lambda: bool(self.of("run.approval")))
            self.assertEqual(svc.active.state if svc.active else None, "waiting")
            busy = await svc.start(RunRequest(id="other", kind="tests"))
            assert busy is not None
            self.assertEqual(busy["error"], "busy")                  # waiting counts as running
            svc.stop("w")
            await asyncio.wait_for(task, 5)                          # the approval was dropped
        self.run_loop(go())
        self.assertEqual([e["type"] for e in self.events], ["run.approval", "run.exit"])
        self.assertEqual(self.events[1]["reason"], "stopped")
        self.assertIsNone(svc.active)

    def test_a_broken_approver_denies(self) -> None:
        class Broken(ScriptedApprover):
            async def ask(self, request: ApprovalRequest, cancel: threading.Event) -> Approval:
                raise RuntimeError("boom")
        self.approver = Broken()
        svc = self.service()
        self.run_loop(svc.start(RunRequest(id="e", kind="command", command="python -c 1")))
        self.assertEqual(self.events[-1]["reason"], "denied")
        self.assertIsNone(svc.active)


class StepsTest(TerminalCase):
    """A plan with steps before its program, like a compiler before the program it builds."""

    def service_with(self, *steps: str, builtin: bool = True) -> TerminalService:
        """Each step is a `python -c` line; the last one is the program."""
        svc = self.service()
        python = sys.executable

        def plan(request: RunRequest) -> Plan:
            made = [Step(("python", "-c", code), (python, "-c", code)) for code in steps]
            last = made.pop()
            return Plan(tokens=last.tokens, argv=last.argv, cwd=self.root, cwd_label=".",
                        before=tuple(made), builtin=builtin)
        svc.planner.plan = plan                                       # type: ignore[method-assign]
        return svc

    def go(self, svc: TerminalService) -> None:
        async def run() -> None:
            self.assertIsNone(await svc.start(RunRequest(id="s", kind="file", path="x")))
            await self.until(self.exited)
        self.run_loop(run())

    def test_each_step_runs_in_turn_as_one_run(self) -> None:
        svc = self.service_with("print('compiled')", "import sys; print('ran'); sys.exit(4)")
        self.go(svc)
        self.assertEqual([e["type"] for e in self.events if e["type"] != "run.output"], ["run.start", "run.exit"])
        self.assertEqual(self.events[0]["command"],
                         "python -c \"print('compiled')\" && python -c \"import sys; print('ran'); sys.exit(4)\"")
        self.assertEqual(self.output().replace("\r\n", "\n"), "compiled\nran\n")
        done = self.of("run.exit")[0]
        self.assertEqual((done["reason"], done["code"]), ("exited", 4))
        self.assertIsNone(svc.active)

    def test_a_failing_step_ends_the_run(self) -> None:
        svc = self.service_with("import sys; print('error: x'); sys.exit(1)", "print('never')")
        self.go(svc)
        self.assertNotIn("never", self.output())
        self.assertEqual(self.of("run.exit")[0]["code"], 1)

    def test_builtin_plans_dont_ask_but_others_do(self) -> None:
        self.go(self.service_with("print(1)", "print(2)"))
        self.assertEqual(self.approver.asked, [])
        self.events.clear()
        self.go(self.service_with("print(1)", "print(2)", builtin=False))
        self.assertEqual(len(self.approver.asked), 1)                 # python -c asks

    @unittest.skipUnless(shutil.which("g++"), "needs g++")
    def test_compiles_and_runs_cpp(self) -> None:
        build = self.root.parent / f"{self.root.name}-build"
        self.addCleanup(shutil.rmtree, build, ignore_errors=True)
        svc = self.service()
        svc.planner = ThisPython(svc.planner.paths, build_dir=build)
        self.make_file("hello.cpp", '#include <iostream>\nint main() { std::cout << "hi from c++" << std::endl; return 2; }\n')
        self.run_loop(svc.start(RunRequest(id="c", kind="file", path="hello.cpp")))
        self.run_loop(self.until(self.exited, seconds=60))
        self.assertIn("hi from c++", self.output())
        self.assertEqual(self.of("run.exit")[0]["code"], 2)
        self.assertEqual(sorted(p.name for p in self.root.iterdir()), ["hello.cpp"])   # nothing left in the project

    def test_a_blocked_step_blocks_even_a_builtin_plan(self) -> None:
        svc = self.service()
        svc.planner.plan = lambda request: Plan(                      # type: ignore[method-assign]
            tokens=("python", "-c", "1"), argv=(sys.executable, "-c", "1"), cwd=self.root, cwd_label=".",
            before=(Step(("shutdown", "/s"), ("shutdown", "/s")),), builtin=True)
        refused = self.run_loop(svc.start(RunRequest(id="b", kind="file", path="x")))
        assert refused is not None
        self.assertEqual(refused["reason"], "blocked")


class PracticeTest(TerminalCase):
    """Practice mode with real programs: a file runs alone, the project's other files out of reach."""

    def practice(self) -> TerminalService:
        build = self.root.parent / f"{self.root.name}-build"
        self.addCleanup(shutil.rmtree, build, ignore_errors=True)
        svc = self.service()
        svc.planner = ThisPython(svc.planner.paths, build_dir=build, practice=True)
        return svc

    def run_file(self, svc: TerminalService, path: str) -> dict:
        self.events.clear()
        self.run_loop(svc.start(RunRequest(id=f"p{time.monotonic_ns()}", kind="file", path=path)))
        self.run_loop(self.until(self.exited, seconds=60))
        return self.of("run.exit")[0]

    def test_a_python_file_cant_import_the_project(self) -> None:
        self.make_file("helper.py", "VALUE = 42\n")
        self.make_file("solve.py", "import helper\nprint(helper.VALUE)\n")
        self.assertEqual(self.run_file(self.service(), "solve.py")["code"], 0)       # normally it can
        done = self.run_file(self.practice(), "solve.py")
        self.assertEqual(done["code"], 1)
        self.assertIn("ModuleNotFoundError", self.output())

    @unittest.skipUnless(shutil.which("g++"), "needs g++")
    def test_cpp_cant_include_the_project(self) -> None:
        self.make_file("helper.h", "int answer() { return 42; }\n")
        self.make_file("main.cpp", '#include "helper.h"\nint main() { return answer(); }\n')
        done = self.run_file(self.practice(), "main.cpp")
        self.assertEqual(done["code"], 1)                                               # the compiler failed
        self.assertIn("helper.h", self.output())
        self.make_file("alone.cpp", '#include <cstdio>\nint main() { std::puts("alone"); }\n')
        self.assertEqual(self.run_file(self.practice(), "alone.cpp")["code"], 0)
        self.assertIn("alone", self.output())

    def test_tests_are_refused(self) -> None:
        refused = self.run_loop(self.practice().start(RunRequest(id="t", kind="tests")))
        assert refused is not None
        self.assertEqual((refused["reason"], refused["error"]), ("failed", "unsupported"))


class LaunchFailureTest(TerminalCase):
    def test_a_program_that_wont_start(self) -> None:
        svc = self.service()

        def fail(*args: object, **kwargs: object) -> runner.Process:
            raise runner.LaunchFailed("Access is denied")
        svc._start = fail                                             # type: ignore[assignment]
        self.make_file("a.py")
        self.run_loop(svc.start(RunRequest(id="f", kind="file", path="a.py")))
        done = self.of("run.exit")[0]
        self.assertEqual((done["reason"], done["error"]), ("failed", "error"))
        self.assertIn("Access is denied", done["message"])
        self.assertIsNone(svc.active)


if __name__ == "__main__":
    unittest.main()
