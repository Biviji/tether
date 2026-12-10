"""The syntax check with the real compiler, when the PC has g++."""
from __future__ import annotations

import shutil
import unittest

from infrastructure.filesystem.path_validator import PathValidator
from modules.check.service import CheckService
from modules.terminal.commands import Planner
from tests.helpers import TempProjectCase


@unittest.skipUnless(shutil.which("g++"), "needs g++")
class GccCheckTest(TempProjectCase):
    def service(self, practice: bool = False) -> CheckService:
        build = self.root.parent / f"{self.root.name}-build"
        self.addCleanup(shutil.rmtree, build, ignore_errors=True)
        return CheckService(Planner(PathValidator(self.root, self.settings.ignored_dirs), build_dir=build,
                                    practice=practice))

    def test_finds_errors_and_warnings_on_their_lines(self) -> None:
        text = "#include <iostream>\nint main() {\n    int unused;\n    std::cout << 1\n    return 0;\n}\n"
        result = self.service().check("main.cpp", text)
        found = {(d.line, d.severity) for d in result.diagnostics}
        self.assertIn((3, "warning"), found)                         # unused variable
        self.assertTrue(any(d.severity == "error" and d.line in (4, 5) for d in result.diagnostics), result)
        self.assertEqual(list(self.root.iterdir()), [])                # nothing written

    def test_clean_code_has_nothing(self) -> None:
        self.assertEqual(self.service().check("ok.cpp", "int main() { return 0; }\n").diagnostics, [])

    def test_neighbours_are_found_except_in_practice_mode(self) -> None:
        self.make_file("src/helper.h", "inline int answer() { return 42; }\n")
        text = '#include "helper.h"\nint main() { return answer(); }\n'
        self.assertEqual(self.service().check("src/main.cpp", text).diagnostics, [])
        (missing,) = [d for d in self.service(practice=True).check("src/main.cpp", text).diagnostics
                      if d.severity == "error"][:1]
        self.assertEqual(missing.line, 1)
        self.assertIn("helper.h", missing.message)


if __name__ == "__main__":
    unittest.main()
