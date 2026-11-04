"""
Turns phone-supplied relative paths into absolute paths that are guaranteed to be
inside the project and outside excluded folders. Every file access goes through
here first; this is the agent's main security boundary.
"""
from __future__ import annotations

from collections.abc import Iterable
from pathlib import Path

from core.errors import ValidationError


class PathValidator:
    def __init__(self, root: Path, ignored_dirs: Iterable[str]):
        self.root = root.resolve()
        self.ignored_dirs = frozenset(ignored_dirs)

    def resolve(self, rel: object) -> Path:
        """Absolute path for `rel`, or ValidationError if it's unsafe."""
        if not isinstance(rel, str) or not rel.strip() or "\x00" in rel:
            raise ValidationError("Invalid path")
        path = (self.root / rel).resolve()       # also follows symlinks, so they can't escape
        if path == self.root or self.root not in path.parents:
            raise ValidationError("Path is outside the project")
        if any(part in self.ignored_dirs for part in path.relative_to(self.root).parts):
            raise ValidationError("That folder is excluded")
        return path

    def relative(self, path: Path) -> str:
        """Project-relative path with "/" separators, as the phone sees it."""
        return path.relative_to(self.root).as_posix()

    def is_listed_dir(self, name: str) -> bool:
        """Folders shown in the file list: not excluded and not hidden."""
        return name not in self.ignored_dirs and not name.startswith(".")
