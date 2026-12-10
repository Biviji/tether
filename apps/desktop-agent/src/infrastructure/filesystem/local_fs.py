"""
Raw disk I/O on absolute paths. No project rules here: callers validate paths
with PathValidator first.
"""
from __future__ import annotations

import os
from collections.abc import Callable, Iterator
from pathlib import Path


class LocalFileSystem:
    def walk(self, root: Path, keep_dir: Callable[[str], bool]) -> Iterator[tuple[list[Path], list[Path]]]:
        """For each folder under root, top down: its subfolders and its files, sorted.
        Folders for which keep_dir() is False are skipped with everything in them."""
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = sorted(d for d in dirnames if keep_dir(d))
            here = Path(dirpath)
            yield [here / d for d in dirnames], [here / f for f in sorted(filenames)]

    def size(self, path: Path) -> int:
        return path.stat().st_size

    def mtime_ns(self, path: Path) -> int:
        return path.stat().st_mtime_ns

    def read_bytes(self, path: Path) -> bytes:
        return path.read_bytes()

    def write_text(self, path: Path, text: str) -> int:
        """Write UTF-8 text exactly as given (no newline translation). Returns the new mtime."""
        path.parent.mkdir(parents=True, exist_ok=True)
        # In place, not temp file + rename: PyCharm handles it well and it never trips
        # over Windows file locks. Files are small, so a torn read is unlikely and the
        # next poll or write corrects it anyway.
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(text)
        return self.mtime_ns(path)

    def touch(self, path: Path) -> bool:
        """Create an empty file if it doesn't exist. Returns True if it was created."""
        if path.exists():
            return False
        path.parent.mkdir(parents=True, exist_ok=True)
        path.touch()
        return True

    def make_dir(self, path: Path) -> None:
        """Create the folder and any missing parents. FileExistsError if it's already there."""
        path.mkdir(parents=True)

    def is_file(self, path: Path) -> bool:
        return path.is_file()

    def is_same_file(self, a: Path, b: Path) -> bool:
        """True if both paths exist and are one file (e.g. differ only in case on Windows)."""
        return a.exists() and b.exists() and os.path.samefile(a, b)

    def exists(self, path: Path) -> bool:
        return path.exists()

    def move(self, src: Path, dst: Path) -> None:
        dst.parent.mkdir(parents=True, exist_ok=True)
        src.rename(dst)

    def delete(self, path: Path) -> None:
        path.unlink()
