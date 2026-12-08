"""Syntax check: reading each checker's output, the commands, and the service's limits."""
from __future__ import annotations

import shutil
from pathlib import Path

from core.errors import AppError, UnsupportedError, ValidationError
from infrastructure.filesystem.path_validator import PathValidator
from infrastructure.process import runner
from modules.check import parse
from modules.check.languages import LANGUAGES, plan
from modules.check.models import Diagnostic
from modules.check.service import CheckService, CheckTimeout
from modules.terminal.commands import WINDOWS, Planner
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

NODE = """\
(node:1) Warning: something about package.json
[stdin]:2
let b = ;
        ^

SyntaxError: Unexpected token ';'
    at wrapSafe (node:internal/modules/cjs/loader:1900:18)

Node.js v26.13.0
"""

TSC = """\
main.ts(1,19): error TS2307: Cannot find module './other' or its corresponding type declarations.
main.ts(2,7): error TS2322: Type 'string' is not assignable to type 'number'.
other.ts(1,1): error TS1109: Expression expected.
main.ts(4,13): error TS2304: Cannot find name 'totl'.
"""

JAVAC = """\
Main.java:3: error: ';' expected
        int x = 5
                 ^
Main.java:5: warning: [rawtypes] found raw type: List
        List y = null;
        ^
Other.java:1: error: class, interface, enum, or record expected
2 errors
"""

RUSTC = """\
<anon>:2:5: error[E0425]: cannot find value `x` in this scope
<anon>:1:4: warning: function `f` is never used
error: aborting due to 1 previous error
"""


class ParseTest(TempProjectCase):
    def test_gcc(self) -> None:
        self.assertEqual(parse.gcc(GCC), [
            Diagnostic(4, 5, "warning", "unused variable 'x' [-Wunused-variable]"),
            Diagnostic(5, 12, "error", "expected ';' before 'return'"),
            Diagnostic(7, 1, "info", "some note without a column"),        # helper.h's own error left out
        ])

    def test_clang_and_windows_line_ends(self) -> None:
        self.assertEqual(parse.gcc(CLANG.replace("\n", "\r\n")),
                         [Diagnostic(1, 10, "error", "'helper.h' file not found")])

    def test_clean_and_capped(self) -> None:
        self.assertEqual(parse.gcc(""), [])
        many = "".join(f"<stdin>:{n}:1: error: e\n" for n in range(1, 500))
        self.assertEqual(len(parse.gcc(many)), parse.MAX_DIAGNOSTICS)

    def test_node_points_with_a_caret(self) -> None:
        self.assertEqual(parse.node(NODE), [Diagnostic(2, 9, "error", "Unexpected token ';'")])
        self.assertEqual(parse.node(""), [])

    def test_tsc_leaves_out_other_files_and_missing_modules(self) -> None:
        self.assertEqual(parse.tsc("main.ts")(TSC), [
            Diagnostic(2, 7, "error", "Type 'string' is not assignable to type 'number'. (TS2322)"),
            Diagnostic(4, 13, "error", "Cannot find name 'totl'. (TS2304)"),
        ])

    def test_javac(self) -> None:
        self.assertEqual(parse.javac("Main.java")(JAVAC), [
            Diagnostic(3, 18, "error", "';' expected"),
            Diagnostic(5, 9, "warning", "[rawtypes] found raw type: List"),
        ])

    def test_one_line_checkers(self) -> None:
        self.assertEqual(parse.rustc(RUSTC), [Diagnostic(2, 5, "error", "cannot find value `x` in this scope"),
                                              Diagnostic(1, 4, "warning", "function `f` is never used")])
        self.assertEqual(parse.gofmt("<standard input>:3:5: expected ';', found x\n"),
                         [Diagnostic(3, 5, "error", "expected ';', found x")])
        self.assertEqual(parse.ruby("-:2: warning: assigned but unused variable - x\n-:4: syntax error, unexpected end\nSyntax OK\n"),
                         [Diagnostic(2, 1, "warning", "assigned but unused variable - x"),
                          Diagnostic(4, 1, "error", "syntax error, unexpected end")])
        php = ("PHP Parse error:  syntax error, unexpected token \"}\" in Standard input code on line 3\n"
               "Parse error: syntax error, unexpected token \"}\" in Standard input code on line 3\n"
               "Errors parsing Standard input code\n")
        self.assertEqual(parse.php(php), [Diagnostic(3, 1, "error", 'syntax error, unexpected token "}"')])
        self.assertEqual(parse.luac("luac: stdin:3: '=' expected near 'x'\n"),
                         [Diagnostic(3, 1, "error", "'=' expected near 'x'")])
        self.assertEqual(parse.bash("bash: line 3: syntax error near unexpected token `fi'\nbash: line 3: `fi fi'\n"),
                         [Diagnostic(3, 1, "error", "syntax error near unexpected token `fi'")])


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

    def test_c_from_the_files_folder_without_building(self) -> None:
        self.make_file("basics/hello.cpp")
        got = plan(self.planner(), "basics/hello.cpp", "int main() {}")
        self.assertEqual(got.checker, "g++")
        self.assertEqual(got.argv, ("/bin/g++", "-fsyntax-only", "-Wall", "-fdiagnostics-color=never",
                                    "-iquote", ".", "-x", "c++", "-"))
        self.assertEqual(got.cwd, self.root / "basics")
        self.assertEqual(got.stdin, b"int main() {}")
        self.assertEqual(plan(self.planner(), "basics/lib.c", "").argv[7:], ("c", "-"))  # not saved yet: fine

    def test_practice_checks_c_from_an_empty_folder(self) -> None:
        self.make_file("hello.cpp")
        self.make_file("helper.h")
        cwd = plan(self.planner(practice=True), "hello.cpp", "").cwd
        self.assertTrue(cwd.is_relative_to(self.build))
        self.assertEqual(list(cwd.iterdir()), [])

    def test_the_text_goes_on_stdin(self) -> None:
        for path, checker in (("a.py", "python"), ("a.js", "node"), ("a.go", "gofmt"), ("a.rb", "ruby"),
                              ("a.php", "php"), ("a.lua", "luac"), ("a.sh", "bash"), ("a.ps1", "pwsh")):
            got = plan(self.planner(), path, "x é")
            self.assertEqual((got.checker, got.stdin, got.cwd), (checker, "x é".encode("utf-8"), self.root), path)
        self.assertEqual(plan(self.planner(), "a.py", "").argv[1:4], ("-I", "-X", "utf8"))   # not the file's folder

    def test_javascript_as_a_module_when_it_imports(self) -> None:
        kind = lambda path, text: plan(self.planner(), path, text).argv[2]
        self.assertEqual(kind("a.js", "const x = require('y');\n"), "--input-type=commonjs")
        self.assertEqual(kind("a.js", "// hi\nimport x from 'y';\n"), "--input-type=module")
        self.assertEqual(kind("a.js", "export default 1;\n"), "--input-type=module")
        self.assertEqual(kind("a.mjs", ""), "--input-type=module")
        self.assertEqual(kind("a.cjs", "import x from 'y';\n"), "--input-type=commonjs")

    def test_typescript_and_java_check_a_copy_outside_the_project(self) -> None:
        got = plan(self.planner(), "web/app.ts", "let a: number = 1;\r\n")
        self.assertEqual(got.checker, "tsc")
        self.assertEqual(got.stdin, b"")
        self.assertTrue(got.cwd.is_relative_to(self.build))
        self.assertEqual((got.cwd / "app.ts").read_bytes(), b"let a: number = 1;\r\n")     # as typed
        self.assertEqual(got.argv[-1], "app.ts")
        self.assertFalse((self.root / "web").exists())

        java = plan(self.planner(), "src/com/acme/App.java", "package com.acme;\nclass App {}\n")
        self.assertEqual(java.checker, "javac")
        self.assertIn("-proc:none", java.argv)
        self.assertEqual(java.argv[java.argv.index("-sourcepath") + 1], str(self.root / "src"))
        self.assertTrue(Path(java.argv[java.argv.index("-d") + 1]).is_relative_to(self.build))
        practice = plan(self.planner(practice=True), "src/com/acme/App.java", "class App {}\n")
        self.assertNotIn("-sourcepath", practice.argv)

    def test_typescript_from_the_project_first(self) -> None:
        local = self.make_file("node_modules/.bin/tsc.cmd" if WINDOWS else "node_modules/.bin/tsc")
        self.assertEqual(plan(self.planner(), "a.ts", "").argv[0], str(local))

    def test_rust_as_a_program_or_a_library(self) -> None:
        main = plan(self.planner(), "src/main.rs", "fn main() {}\n").argv
        self.assertEqual(main[main.index("--crate-type") + 1], "bin")
        lib = plan(self.planner(), "src/lib.rs", "pub fn f() {}\n").argv
        self.assertEqual(lib[lib.index("--crate-type") + 1], "lib")
        out = Path(lib[lib.index("-o") + 1])
        self.assertTrue(out.is_relative_to(self.build))

    def test_what_it_cant_check(self) -> None:
        for path in ("notes.txt", "x.pl", "Makefile"):
            with self.assertRaises(UnsupportedError, msg=path):
                plan(self.planner(), path, "")
        with self.assertRaises(ValidationError):
            plan(self.planner(), "../elsewhere.cpp", "")
        self.assertNotIn(".pl", LANGUAGES)               # perl -c runs BEGIN blocks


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

    def test_each_language_reads_its_own_checker(self) -> None:
        result = self.service(lambda *a, **k: runner.Captured(1, NODE)).check("a.js", "let b = ;\n")
        self.assertEqual((result.checker, result.diagnostics), ("node", [Diagnostic(2, 9, "error", "Unexpected token ';'")]))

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
