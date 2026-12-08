"""What may run without asking, how a request becomes a command, and the approval prompt."""
from __future__ import annotations

import asyncio
import io
import json
import os
import shutil
import sys
import threading
import unittest
from pathlib import Path

from core.errors import NotFoundError, UnsupportedError, ValidationError
from infrastructure.console.prompt import ConsolePrompt
from infrastructure.filesystem.path_validator import PathValidator
from modules.terminal.approval import NO_TERMINAL, Answer, ApprovalRequest, ConsoleApprover, parse_answer
from modules.terminal.commands import EXE, Planner, project_env
from modules.terminal.exceptions import ProgramMissing
from modules.terminal.models import RunRequest, join_command
from modules.terminal.rules import Rules, SavedRules, Verdict, program_name, split_command
from tests.helpers import TempProjectCase


class SplitCommandTest(unittest.TestCase):
    def test_spaces_and_quotes(self) -> None:
        self.assertEqual(split_command("  python  agent.py --port 8000 "), ["python", "agent.py", "--port", "8000"])
        self.assertEqual(split_command('pytest -k "a and b" \'x y\''), ["pytest", "-k", "a and b", "x y"])
        self.assertEqual(split_command('echo ""'), ["echo", ""])

    def test_no_shell_and_no_escapes(self) -> None:
        self.assertEqual(split_command(r"python C:\work\a.py | more && del x"),
                         ["python", r"C:\work\a.py", "|", "more", "&&", "del", "x"])

    def test_refuses_broken_lines(self) -> None:
        for line in ("", "   ", 'echo "open', "a\x00b"):
            with self.assertRaises(ValidationError, msg=line):
                split_command(line)

    def test_join_splits_back_the_same(self) -> None:
        for tokens in (["python", "a b.py"], ["echo", 'say "hi"'], ["x", ""]):
            self.assertEqual(split_command(join_command(tokens)), tokens)

    def test_program_names(self) -> None:
        self.assertEqual(program_name(r"C:\Python311\python.exe"), "python")
        self.assertEqual(program_name("py"), "python")
        self.assertEqual(program_name("NPM.CMD"), "npm")
        self.assertEqual(program_name("/usr/bin/python3"), "python")


class RulesTest(TempProjectCase):
    def setUp(self) -> None:
        super().setUp()
        self.paths = PathValidator(self.root, self.settings.ignored_dirs)
        self.rules_file = self.root.parent / f"{self.root.name}-rules.json"
        self.addCleanup(lambda: self.rules_file.unlink(missing_ok=True))
        self.saved = SavedRules(self.rules_file, self.root)
        self.rules = Rules(self.saved, self._in_project)

    def _in_project(self, path: Path) -> bool:
        try:
            self.paths.resolve(os.path.relpath(path, self.root))
            return True
        except (ValidationError, ValueError):
            return False

    def check(self, line: str, cwd: Path | None = None) -> Verdict:
        return self.rules.check(split_command(line), cwd or self.root)

    def test_built_in_allowed(self) -> None:
        for line in ("python -m pytest -q", "pytest tests/", "py -m unittest", "npm test", "npm run build --watch",
                     "npm start", "python3 -m pytest"):
            self.assertIs(self.check(line), Verdict.ALLOW, line)

    def test_project_scripts_are_allowed(self) -> None:
        self.make_file("app/agent.py")
        self.assertIs(self.check("python app/agent.py --port 1"), Verdict.ALLOW)
        self.assertIs(self.check("python agent.py", self.root / "app"), Verdict.ALLOW)
        self.assertIs(self.check("node app/server.mjs"), Verdict.ALLOW)

    def test_anything_else_asks(self) -> None:
        for line in ("python -c print(1)", "python ../outside.py", "python .git/hooks/x.py", "pip install requests",
                     "git push", "npm install", "npx something", "python", "node -e 1", "notepad"):
            self.assertIs(self.check(line), Verdict.ASK, line)

    def test_a_program_given_as_a_path_always_asks(self) -> None:
        self.make_file("agent.py")
        self.assertIs(self.check(r"C:\Downloads\python.exe agent.py"), Verdict.ASK)
        self.assertIs(self.check("./node_modules/.bin/pytest"), Verdict.ASK)
        self.assertFalse(Rules.can_remember(["/usr/bin/npm", "test"]))
        self.assertTrue(Rules.can_remember(["npm", "test"]))

    def test_blocked_whatever_the_case(self) -> None:
        for line in ("rm -rf /", "RM -RF build", "del /S *.py", "Remove-Item -Recurse x", "shutdown /s", "format C:"):
            self.assertIs(self.check(line), Verdict.BLOCK, line)

    def test_always_allowed_commands_are_saved_per_project(self) -> None:
        self.assertIs(self.check("pip install -r requirements.txt"), Verdict.ASK)
        self.saved.allow(["pip.exe", "install", "-r", "requirements.txt"])
        self.saved.allow(["pip", "install", "-r", "requirements.txt"])           # once is enough
        self.assertIs(self.check("pip install -r requirements.txt"), Verdict.ALLOW)
        self.assertIs(self.check("pip install -r requirements.txt --upgrade"), Verdict.ALLOW)
        self.assertIs(self.check("pip install requests"), Verdict.ASK)
        data = json.loads(self.rules_file.read_text(encoding="utf-8"))
        self.assertEqual(data["projects"][str(self.root)]["allow"], [["pip", "install", "-r", "requirements.txt"]])
        other = Rules(SavedRules(self.rules_file, self.root / "other"), self._in_project)
        self.assertIs(other.check(["pip", "install", "-r", "requirements.txt"], self.root), Verdict.ASK)

    def test_hand_written_block_rules_count(self) -> None:
        self.rules_file.write_text(json.dumps({"projects": {str(self.root): {"block": [["npm", "run", "deploy"]]}}}))
        self.assertIs(self.check("npm run deploy --prod"), Verdict.BLOCK)
        self.assertIs(self.check("npm run build"), Verdict.ALLOW)

    def test_a_broken_rules_file_is_no_rules(self) -> None:
        self.rules_file.write_text("{not json")
        self.assertIs(self.check("pip list"), Verdict.ASK)
        self.saved.allow(["pip", "list"])                                         # and saving still works
        self.assertIs(self.check("pip list"), Verdict.ALLOW)


class FakePlanner(Planner):
    """Every program is "found" at a fixed place: these tests are about the command lines."""

    def program(self, name: str) -> str:
        return f"/bin/{name}"


class PlannerTest(TempProjectCase):
    def setUp(self) -> None:
        super().setUp()
        self.build = self.root.parent / f"{self.root.name}-build"
        self.addCleanup(shutil.rmtree, self.build, ignore_errors=True)
        self.planner = FakePlanner(PathValidator(self.root, self.settings.ignored_dirs), base_env={"PATH": ""},
                                   build_dir=self.build)

    def plan(self, **fields: str):
        return self.planner.plan(RunRequest(id="r1", **fields))  # type: ignore[arg-type]

    def test_run_a_file(self) -> None:
        self.make_file("sol/two_sum.py")
        plan = self.plan(kind="file", path="sol/two_sum.py")
        self.assertEqual(plan.tokens, ("python", "sol/two_sum.py"))
        self.assertEqual(plan.argv, ("/bin/python", "sol/two_sum.py"))
        self.assertEqual((plan.cwd, plan.cwd_label, plan.command), (self.root, ".", "python sol/two_sum.py"))
        self.make_file("web/app.mjs")
        self.assertEqual(self.plan(kind="file", path="web/app.mjs", cwd="web").tokens, ("node", "app.mjs"))

    def test_run_other_languages(self) -> None:
        cases = {
            "app.rb": ("ruby", "app.rb"),
            "main.go": ("go", "run", "main.go"),
            "Main.java": ("java", "Main.java"),
            "index.ts": ("node", "index.ts"),
            "build.ps1": ("pwsh", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "build.ps1"),
            "Program.cs": ("dotnet", "run", "Program.cs"),
            "deploy.sh": ("bash", "deploy.sh"),
        }
        for name, tokens in cases.items():
            self.make_file(name)
            plan = self.plan(kind="file", path=name)
            self.assertEqual(plan.tokens, tokens, name)
            self.assertTrue(plan.builtin, name)
            self.assertEqual(plan.before, (), name)

    def test_compiled_files_build_outside_the_project_then_run(self) -> None:
        self.make_file("basics/hello.cpp")
        plan = self.plan(kind="file", path="basics/hello.cpp")
        binary = plan.argv[0]
        self.assertTrue(binary.endswith(f"hello{EXE}"))
        self.assertTrue(Path(binary).parent.is_dir())                    # the compiler won't make it
        self.assertTrue(Path(binary).is_relative_to(self.build))
        self.assertFalse(Path(binary).is_relative_to(self.root))
        (step,) = plan.before
        self.assertEqual(step.argv, ("/bin/g++", "basics/hello.cpp", "-o", binary))
        self.assertEqual(step.tokens[:3], ("g++", "basics/hello.cpp", "-o"))
        self.assertTrue(plan.builtin)
        self.assertTrue(plan.command.startswith("g++ basics/hello.cpp -o "))
        self.assertIn(" && ", plan.command)
        self.make_file("basics/hello.c")
        self.assertEqual(self.plan(kind="file", path="basics/hello.c").before[0].tokens[0], "gcc")
        self.make_file("tool.rs")
        self.assertEqual(self.plan(kind="file", path="tool.rs").before[0].tokens[0], "rustc")

    def test_the_first_installed_compiler(self) -> None:
        class OnlyClang(Planner):
            def program(self, name: str) -> str:
                if name.startswith("clang"):
                    return f"/bin/{name}"
                raise ProgramMissing(name)
        planner = OnlyClang(PathValidator(self.root, self.settings.ignored_dirs), base_env={"PATH": ""},
                            build_dir=self.build)
        self.make_file("a.cpp")
        self.assertEqual(planner.plan(RunRequest(id="r", kind="file", path="a.cpp")).before[0].tokens[0], "clang++")
        self.make_file("a.java")
        with self.assertRaises(ProgramMissing) as caught:
            planner.plan(RunRequest(id="r", kind="file", path="a.java"))
        self.assertIn("java isn't installed", caught.exception.message)

    def test_rust_in_a_cargo_project(self) -> None:
        self.make_file("Cargo.toml")
        for rel, tokens in {
            "src/main.rs": ("cargo", "run"),
            "src/bin/tool.rs": ("cargo", "run", "--bin", "tool"),
            "examples/demo.rs": ("cargo", "run", "--example", "demo"),
        }.items():
            self.make_file(rel)
            plan = self.plan(kind="file", path=rel)
            self.assertEqual((plan.tokens, plan.before, plan.builtin), (tokens, (), True), rel)

    def practice(self, base_env: dict[str, str] | None = None) -> Planner:
        return FakePlanner(PathValidator(self.root, self.settings.ignored_dirs), base_env=base_env or {"PATH": ""},
                           build_dir=self.build, practice=True)

    def test_practice_runs_a_copy_of_the_file_alone(self) -> None:
        self.make_file("sol/two_sum.py", "print(1)\n")
        self.make_file("sol/helper.py")
        plan = self.practice().plan(RunRequest(id="r", kind="file", path="sol/two_sum.py", cwd="sol"))
        self.assertEqual((plan.tokens, plan.cwd_label, plan.builtin), (("python", "two_sum.py"), "sol", True))
        self.assertTrue(plan.cwd.is_relative_to(self.build))
        self.assertEqual([p.name for p in plan.cwd.iterdir()], ["two_sum.py"])      # no helper.py
        self.assertEqual((plan.cwd / "two_sum.py").read_text(), "print(1)\n")

    def test_practice_starts_from_an_empty_folder_every_run(self) -> None:
        self.make_file("a.py")
        planner = self.practice()
        first = planner.plan(RunRequest(id="r", kind="file", path="a.py"))
        (first.cwd / "left_over.txt").write_text("x")
        second = planner.plan(RunRequest(id="r", kind="file", path="a.py"))
        self.assertEqual([p.name for p in second.cwd.iterdir()], ["a.py"])

    def test_practice_compiles_next_to_the_copy_and_ignores_cargo(self) -> None:
        self.make_file("hello.cpp")
        self.make_file("Cargo.toml")
        self.make_file("src/main.rs")
        planner = self.practice()
        plan = planner.plan(RunRequest(id="r", kind="file", path="hello.cpp"))
        self.assertEqual(Path(plan.argv[0]), plan.cwd / f"hello{EXE}")
        self.assertEqual(plan.before[0].argv[1], "hello.cpp")
        rust = planner.plan(RunRequest(id="r", kind="file", path="src/main.rs"))
        self.assertEqual(rust.before[0].tokens[0], "rustc")                         # not cargo run

    def test_practice_refuses_tests_and_typed_commands(self) -> None:
        for request in (RunRequest(id="r", kind="tests"), RunRequest(id="r", kind="command", command="npm run dev")):
            with self.assertRaises(UnsupportedError, msg=request.kind) as caught:
                self.practice().plan(request)
            self.assertIn("one file at a time", caught.exception.message)

    def test_practice_drops_other_places_to_find_code(self) -> None:
        planner = self.practice({"PATH": "", "PYTHONPATH": str(self.root), "NODE_PATH": "x", "HOME": "h"})
        self.assertNotIn("PYTHONPATH", planner.env)
        self.assertNotIn("NODE_PATH", planner.env)
        self.assertEqual(planner.env["HOME"], "h")

    def test_files_it_cant_run(self) -> None:
        self.make_file("notes.txt")
        with self.assertRaises(UnsupportedError):
            self.plan(kind="file", path="notes.txt")
        with self.assertRaises(NotFoundError):
            self.plan(kind="file", path="missing.py")
        with self.assertRaises(ValidationError):
            self.plan(kind="file", path="../elsewhere.py")

    def test_run_tests(self) -> None:
        self.assertEqual(self.plan(kind="tests").tokens, ("python", "-m", "pytest", "-q"))
        self.make_file("tests/test_a.py")
        self.assertEqual(self.plan(kind="tests", path="tests/test_a.py").tokens,
                         ("python", "-m", "pytest", "-q", "tests/test_a.py"))

    def test_npm_tests_for_a_javascript_project(self) -> None:
        self.make_file("package.json", json.dumps({"scripts": {"test": "vitest"}}))
        self.assertEqual(self.plan(kind="tests").tokens, ("npm", "test"))
        self.make_file("requirements.txt")
        self.assertEqual(self.plan(kind="tests").tokens[:3], ("python", "-m", "pytest"))

    def test_tests_for_other_projects(self) -> None:
        for marker, tokens in {
            "Cargo.toml": ("cargo", "test"),
            "go.mod": ("go", "test", "./..."),
            "pom.xml": ("mvn", "test"),
            "build.gradle.kts": ("gradle", "test"),
            "App.csproj": ("dotnet", "test"),
        }.items():
            self.make_file(marker)
            plan = self.plan(kind="tests")
            self.assertEqual((plan.tokens, plan.builtin), (tokens, True), marker)
            (self.root / marker).unlink()
        self.make_file("go.mod")
        self.make_file("requirements.txt")                                # Python setup wins, as over npm
        self.assertEqual(self.plan(kind="tests").tokens[:3], ("python", "-m", "pytest"))

    def test_the_folder_stays_in_the_project(self) -> None:
        (self.root / "sub").mkdir()
        self.assertEqual(self.plan(kind="command", command="ls", cwd="sub").cwd_label, "sub")
        for cwd in ("..", ".git", "nope", "/"):
            with self.assertRaises((ValidationError, NotFoundError), msg=cwd):
                self.plan(kind="command", command="ls", cwd=cwd)

    def test_a_typed_command(self) -> None:
        plan = self.plan(kind="command", command='pytest -k "two sum"')
        self.assertEqual(plan.argv, ("/bin/pytest", "-k", "two sum"))
        self.assertEqual(plan.command, 'pytest -k "two sum"')
        with self.assertRaises(ValidationError):
            self.plan(kind="command", command="  ")

    def test_batch_programs_never_get_cmd_syntax(self) -> None:
        class Cmd(Planner):
            def program(self, name: str) -> str:
                return f"C:/nodejs/{name}.cmd"
        planner = Cmd(PathValidator(self.root, self.settings.ignored_dirs), base_env={"PATH": ""})
        for line in ("npm run build & calc", "npm test | more", "npm run x -- %PATH%"):
            with self.assertRaises(UnsupportedError, msg=line):
                planner.plan(RunRequest(id="r", kind="command", command=line))
        self.assertEqual(planner.plan(RunRequest(id="r", kind="command", command='npm run "my build"')).argv[1:],
                         ("run", "my build"))

    def test_the_projects_venv_comes_first(self) -> None:
        self.make_file(".venv/pyvenv.cfg", "home = x\n")
        env = project_env(self.root, {"PATH": "/usr/bin", "PYTHONHOME": "/x"})
        bin_dir = self.root / ".venv" / ("Scripts" if sys.platform == "win32" else "bin")
        self.assertEqual(env["PATH"].split(os.pathsep)[0], str(bin_dir))
        self.assertEqual(env["VIRTUAL_ENV"], str(self.root / ".venv"))
        self.assertNotIn("PYTHONHOME", env)
        self.assertEqual((env["PYTHONUNBUFFERED"], env["PYTHONUTF8"]), ("1", "1"))

    def test_never_the_agents_own_venv(self) -> None:
        if sys.prefix == sys.base_prefix:
            self.skipTest("the tests don't run in a venv")
        own = str(Path(sys.prefix) / ("Scripts" if sys.platform == "win32" else "bin"))
        env = project_env(self.root, {"PATH": os.pathsep.join([own, "/usr/bin"]), "VIRTUAL_ENV": sys.prefix})
        self.assertEqual(env["PATH"], "/usr/bin")
        self.assertNotIn("VIRTUAL_ENV", env)


@unittest.skipUnless(sys.platform == "win32", "Windows' bash.exe")
class GitBashTest(TempProjectCase):
    def test_git_bash_instead_of_the_wsl_launcher(self) -> None:
        apps = self.make_file("WindowsApps/bash.exe").parent
        git = self.make_file("Git/cmd/git.exe").parent
        bash = self.make_file("Git/bin/bash.exe")
        env = {"PATH": os.pathsep.join([str(apps), str(git)]), "PATHEXT": ".EXE"}
        planner = Planner(PathValidator(self.root, self.settings.ignored_dirs), base_env=env)
        self.assertEqual(Path(planner.program("bash")), bash)
        without_git = Planner(PathValidator(self.root, self.settings.ignored_dirs), base_env={**env, "PATH": str(apps)})
        self.assertEqual(Path(without_git.program("bash")).parent, apps)        # WSL may still have a Linux


class ApprovalAnswerTest(unittest.TestCase):
    def test_only_a_clear_yes_allows(self) -> None:
        self.assertIs(parse_answer("y", can_remember=True), Answer.ONCE)
        self.assertIs(parse_answer(" YES ", can_remember=True), Answer.ONCE)
        self.assertIs(parse_answer("a", can_remember=True), Answer.ALWAYS)
        self.assertIs(parse_answer("always", can_remember=False), Answer.DENY)
        for line in ("", "n", "yy", "ok", "sure"):
            self.assertIs(parse_answer(line, can_remember=True), Answer.DENY, line)


class FakeTerminal(io.StringIO):
    """stdin of a terminal: lines arrive when typed."""

    def __init__(self) -> None:
        super().__init__()
        self._lines: list[str] = []
        self._ready = threading.Condition()

    def isatty(self) -> bool:
        return True

    def type(self, line: str) -> None:
        with self._ready:
            self._lines.append(line)
            self._ready.notify()

    def readline(self, size: int = -1) -> str:                 # type: ignore[override]
        with self._ready:
            self._ready.wait_for(lambda: bool(self._lines))
            return self._lines.pop(0)


class ConsolePromptTest(unittest.TestCase):
    def test_answers_and_timeouts(self) -> None:
        stdin, out = FakeTerminal(), io.StringIO()
        prompt = ConsolePrompt(stdin, out)
        self.assertTrue(prompt.interactive)
        threading.Timer(0.1, stdin.type, ["y\n"]).start()
        self.assertEqual(prompt.ask("Allow? ", timeout=5), "y")
        self.assertIn("Allow? ", out.getvalue())
        self.assertIsNone(prompt.ask("Again? ", timeout=0.3))       # nobody answers
        stdin.type("late\n")                                         # typed after it gave up
        threading.Timer(0.3, stdin.type, ["n\n"]).start()
        self.assertEqual(prompt.ask("Third? ", timeout=5), "n")      # the stray line is ignored

    def test_cancel(self) -> None:
        prompt = ConsolePrompt(FakeTerminal(), io.StringIO())
        cancel = threading.Event()
        threading.Timer(0.1, cancel.set).start()
        self.assertIsNone(prompt.ask("Allow? ", timeout=5, cancel=cancel))

    def test_end_of_input_or_no_terminal(self) -> None:
        self.assertFalse(ConsolePrompt(io.StringIO(""), io.StringIO()).interactive)
        closed = FakeTerminal()
        closed.type("")                                              # Ctrl+Z / Ctrl+D
        prompt = ConsolePrompt(closed, io.StringIO())
        self.assertIsNone(prompt.ask("Allow? ", timeout=5))
        self.assertFalse(prompt.interactive)

    def test_input_ending_while_it_asks_is_no_terminal_not_a_timeout(self) -> None:
        stdin = FakeTerminal()
        approver = ConsoleApprover(ConsolePrompt(stdin, io.StringIO()), timeout=60)
        threading.Timer(0.1, stdin.type, [""]).start()               # the console is closed
        request = ApprovalRequest(command="git status", folder=".", client="phone", can_remember=True)
        approval = asyncio.run(approver.ask(request, threading.Event()))
        self.assertEqual((approval.answer, approval.message), (Answer.DENY, NO_TERMINAL))


if __name__ == "__main__":
    unittest.main()
