"""Syntax check: reading compiler output, the command, and the service's limits."""
from __future__ import annotations

import shutil
from pathlib import Path

from core.errors import AppError, UnsupportedError, ValidationError
from infrastructure.filesystem.path_validator import PathValidator
from infrastructure.process import runner
from modules.check.models import Diagnostic
from modules.check.parse import MAX_DIAGNOSTICS, parse_diagnostics
from modules.check.service import CheckService, CheckTimeout
from modules.terminal.commands import Planner
from tests.helpers import TempProjectCase

GCC = """\
<stdin>: In function 'int main()':
<stdin>:4:5: warning: unused variable 'x' [-Wunused-variable]
    4 |     int x;
      |     ^
<stdin>:5:12: error: expected ';' before 'return'
    5 |     cout << 1
      |            ^
      |            ;
In file included from <stdin>:1:
helper.h:2:1: error: 'oops' does not name a type
<stdin>:7: note: some note without a column
"""

CLANG = "<stdin>:1:10: fatal error: 'helper.h' file not found\n#include \"helper.h\"\n         ^~~~~~~~~~\n1 error generated.\n"


class ParseTest(TempProjectCase):
    def test_gcc(self) -> None:
        self.assertEqual(parse_diagnostics(GCC), [
            Diagnostic(4, 5, "warning", "unused variable 'x' [-Wunused-variable]"),
            Diagnostic(5, 12, "error", "expected ';' before 'return'"),
            Diagnostic(7, 1, "info", "some note without a column"),        # helper.h's own error left out
        ])

    def test_clang_and_windows_line_ends(self) -> None:
        self.assertEqual(parse_diagnostics(CLANG.replace("\n", "\r\n")),
                         [Diagnostic(1, 10, "error", "'helper.h' file not found")])

    def test_clean_and_capped(self) -> None:
        self.assertEqual(parse_diagnostics(""), [])
        many = "".join(f"<stdin>:{n}:1: error: e\n" for n in range(1, 500))
        self.assertEqual(len(parse_diagnostics(many)), MAX_DIAGNOSTICS)


class FakePlanner(Planner):
    def program(self, name: str) -> str:
        return f"/bin/{name}"


class CommandTest(TempProjectCase):
    def setUp(self) -> None:
        super().setUp()
        self.build = self.root.parent / f"{self.root.name}-build"
        self.addCleanup(shutil.rmtree, self.build, ignore_errors=True)

    def planner(self, practice: bool = False) -> Planner:
        return FakePlanner(PathValidator(self.root, self.settings.ignored_dirs), base_env={"PATH": ""},
                           build_dir=self.build, practice=practice)

    def test_checks_from_the_files_folder_without_building(self) -> None:
        self.make_file("basics/hello.cpp")
        compiler, argv, cwd = self.planner().syntax_check("basics/hello.cpp")
        self.assertEqual(compiler, "g++")
        self.assertEqual(argv, ("/bin/g++", "-fsyntax-only", "-Wall", "-fdiagnostics-color=never",
                                "-iquote", ".", "-x", "c++", "-"))
        self.assertEqual(cwd, self.root / "basics")
        self.assertEqual(self.planner().syntax_check("basics/lib.c")[1][7:], ("c", "-"))  # not saved yet: fine

    def test_practice_checks_from_an_empty_folder(self) -> None:
        self.make_file("hello.cpp")
        self.make_file("helper.h")
        _, _, cwd = self.planner(practice=True).syntax_check("hello.cpp")
        self.assertTrue(cwd.is_relative_to(self.build))
        self.assertEqual(list(cwd.iterdir()), [])

    def test_only_c_and_cpp(self) -> None:
        with self.assertRaises(UnsupportedError):
            self.planner().syntax_check("main.py")
        with self.assertRaises(ValidationError):
            self.planner().syntax_check("../elsewhere.cpp")


class ServiceTest(TempProjectCase):
    def service(self, capture) -> CheckService:
        planner = FakePlanner(PathValidator(self.root, self.settings.ignored_dirs), base_env={"PATH": ""})
        return CheckService(planner, capture=capture)

    def test_sends_the_text_and_reads_the_answer(self) -> None:
        got: dict = {}

        def capture(argv, *, cwd: Path, env, stdin: bytes, timeout: float) -> runner.Captured:
            got.update(argv=argv, stdin=stdin)
            return runner.Captured(1, GCC)
        result = self.service(capture).check("main.cpp", "int main() { é }")
        self.assertEqual(result.checker, "g++")
        self.assertEqual(len(result.diagnostics), 3)
        self.assertEqual(got["stdin"], "int main() { é }".encode("utf-8"))

    def test_timeout_failure_and_size(self) -> None:
        with self.assertRaises(CheckTimeout):
            self.service(lambda *a, **k: runner.Captured(None, "")).check("main.cpp", "")

        def fails(*a, **k) -> runner.Captured:
            raise runner.LaunchFailed("Access is denied")
        with self.assertRaises(AppError) as caught:
            self.service(fails).check("main.cpp", "")
        self.assertIn("Access is denied", caught.exception.message)
        with self.assertRaises(ValidationError):
            self.service(lambda *a, **k: runner.Captured(0, "")).check("main.cpp", "x" * 1_000_001)
