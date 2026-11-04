from __future__ import annotations

from core.errors import ValidationError
from infrastructure.filesystem.path_validator import PathValidator
from tests.helpers import TempProjectCase


class PathValidatorTest(TempProjectCase):
    def setUp(self) -> None:
        super().setUp()
        self.paths = PathValidator(self.root, {".git", "node_modules"})

    def test_resolves_paths_inside_the_project(self) -> None:
        self.assertEqual(self.paths.resolve("src/a.py"), self.root / "src" / "a.py")
        self.assertEqual(self.paths.relative(self.root / "src" / "a.py"), "src/a.py")

    def test_rejects_unsafe_paths(self) -> None:
        cases = {
            "../outside.py": "outside",
            "src/../../outside.py": "outside",
            "": "Invalid",
            "   ": "Invalid",
            "a\x00b": "Invalid",
            ".": "outside",                 # the root itself is not a file
            ".git/config": "excluded",
            "web/node_modules/x.js": "excluded",
        }
        for rel, message in cases.items():
            with self.subTest(rel=rel), self.assertRaises(ValidationError) as caught:
                self.paths.resolve(rel)
            self.assertIn(message, caught.exception.message)

    def test_rejects_non_strings(self) -> None:
        for value in (None, 5, ["a.py"]):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                self.paths.resolve(value)

    def test_listed_dirs_skip_hidden_and_excluded(self) -> None:
        self.assertTrue(self.paths.is_listed_dir("src"))
        self.assertFalse(self.paths.is_listed_dir(".cache"))
        self.assertFalse(self.paths.is_listed_dir("node_modules"))
