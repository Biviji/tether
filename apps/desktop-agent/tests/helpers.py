"""Shared test fixtures."""
from __future__ import annotations

import shutil
import tempfile
import unittest
from pathlib import Path

from config import Settings
from infrastructure.filesystem.local_fs import LocalFileSystem
from infrastructure.filesystem.path_validator import PathValidator
from modules.files.service import FileService


class TempProjectCase(unittest.TestCase):
    """Gives each test a fresh, empty project folder in self.root."""

    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="tether-test-")).resolve()
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        self.settings = Settings(project_root=self.root)

    def make_file(self, rel: str, content: bytes | str = b"") -> Path:
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content.encode() if isinstance(content, str) else content)
        return path

    def file_service(self, **limits: int) -> FileService:
        return FileService(
            PathValidator(self.root, self.settings.ignored_dirs),
            LocalFileSystem(),
            max_file_bytes=limits.get("max_file_bytes", self.settings.max_file_bytes),
            max_listed_files=limits.get("max_listed_files", self.settings.max_listed_files),
        )
