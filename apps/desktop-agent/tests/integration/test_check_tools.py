"""The syntax check with the PC's real tools: each test runs when its tool is installed."""
from __future__ import annotations

import shutil
import unittest

from infrastructure.filesystem.path_validator import PathValidator
from modules.check.service import CheckService
from modules.terminal.commands import Planner
from tests.helpers import TempProjectCase


def needs(*programs: str):
    return unittest.skipUnless(any(shutil.which(p) for p in programs), f"needs {' or '.join(programs)}")


class ToolsCheckTest(TempProjectCase):
    def setUp(self) -> None:
        super().setUp()
        build = self.root.parent / f"{self.root.name}-build"
        self.addCleanup(shutil.rmtree, build, ignore_errors=True)
        self.service = CheckService(Planner(PathValidator(self.root, self.settings.ignored_dirs), build_dir=build))

    def found(self, path: str, text: str) -> list[tuple[int, str]]:
        result = self.service.check(path, text)
        self.assertEqual(list(self.root.iterdir()), [])                # nothing written into the project
        return [(d.line, d.severity) for d in result.diagnostics]

    def test_python(self) -> None:          # the agent's own Python is always there
        self.assertEqual(self.found("a.py", "def f(:\n    pass\n"), [(1, "error")])
        self.assertEqual(self.found("b.py", "if True:\nprint(1)\n"), [(2, "error")])
        self.assertEqual(self.found("c.py", "x = 1\ny = '\\d'\n"), [(2, "warning")])
        self.assertEqual(self.found("ok.py", "print('hi')\n"), [])

    @needs("node")
    def test_javascript(self) -> None:
        self.assertEqual(self.found("a.js", "const a = 1;\nlet b = ;\n"), [(2, "error")])
        self.assertEqual(self.found("m.js", "import x from 'y';\nexport const a = (;\n"), [(2, "error")])
        self.assertEqual(self.found("ok.cjs", "const fs = require('fs');\n"), [])

    @needs("tsc")
    def test_typescript(self) -> None:
        text = "import { x } from './other';\nconst a: number = 'hi';\nconsole.log(totl, x);\n"
        self.assertEqual(self.found("a.ts", text), [(2, "error"), (3, "error")])    # not ./other

    @needs("bash")
    def test_shell(self) -> None:
        self.assertEqual(self.found("a.sh", "if true; then\n  echo hi\nfi fi\n"), [(3, "error")])
        self.assertEqual(self.found("ok.sh", "echo hi\n"), [])

    @needs("pwsh", "powershell")
    def test_powershell(self) -> None:
        self.assertIn((2, "error"), self.found("a.ps1", "function f {\n  if ($x -eq 1 {\n}\n"))
        self.assertEqual(self.found("ok.ps1", "Write-Host 'hi'\n"), [])

    @needs("javac")
    def test_java(self) -> None:
        self.assertEqual(self.found("Main.java", "class Main {\n  int x = 5\n}\n"), [(2, "error")])

    @needs("gofmt")
    def test_go(self) -> None:
        self.assertEqual(self.found("main.go", "package main\nfunc main() {\n  x := (1\n}\n")[0][1], "error")

    @needs("rustc")
    def test_rust(self) -> None:
        self.assertIn((2, "error"), self.found("main.rs", "fn main() {\n    println!(\"{}\", x);\n}\n"))

    @needs("ruby")
    def test_ruby(self) -> None:
        self.assertEqual(self.found("a.rb", "def f\n  puts 1\n")[0][1], "error")

    @needs("php")
    def test_php(self) -> None:
        self.assertEqual(self.found("a.php", "<?php\necho 1\n}\n"), [(3, "error")])
