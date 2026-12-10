"""
Project file operations: list, read, write, create, rename, delete, and making folders.

Rules that live here:
- every path is validated (PathValidator) before touching the disk
- files over the size limit, binary files and non-UTF-8 files are refused
- the phone always sees "\n" line endings; a file that had "\r\n" on disk keeps them
"""
from __future__ import annotations

from pathlib import Path

from core.logging import get_logger
from infrastructure.filesystem.local_fs import LocalFileSystem
from infrastructure.filesystem.path_validator import PathValidator
from modules.files.exceptions import (
    FileAlreadyExistsError, FileMissingError, FolderAlreadyExistsError, FileTooLargeError, NotATextFileError, SameNameError,
)
from modules.files.models import FileContent, FileListing

log = get_logger(__name__)


class FileService:
    def __init__(self, validator: PathValidator, fs: LocalFileSystem, *,
                 max_file_bytes: int, max_listed_files: int):
        self._paths = validator
        self._fs = fs
        self._max_bytes = max_file_bytes
        self._max_listed = max_listed_files
        self._crlf: dict[str, bool] = {}        # normalized rel path -> file uses "\r\n"

    @property
    def root_name(self) -> str:
        return self._paths.root.name

    # ------------------------------------------------------------------ queries
    def list_files(self) -> FileListing:
        files: list[str] = []
        folders: list[str] = []
        for dirs, paths in self._fs.walk(self._paths.root, keep_dir=self._paths.is_listed_dir):
            folders.extend(self._paths.relative(d) for d in dirs)
            for path in paths:
                try:
                    if self._fs.size(path) > self._max_bytes:
                        continue
                except OSError:
                    continue
                files.append(self._paths.relative(path))
                if len(files) >= self._max_listed:
                    break
            if len(files) >= self._max_listed:
                break
        return FileListing(root_name=self.root_name, files=sorted(files), folders=sorted(folders))

    def read(self, rel: str) -> FileContent:
        path = self._paths.resolve(rel)
        try:
            if self._fs.size(path) > self._max_bytes:
                raise FileTooLargeError()
            mtime = self._fs.mtime_ns(path)
            raw = self._fs.read_bytes(path)
        except FileNotFoundError:
            raise FileMissingError() from None
        if b"\x00" in raw:
            raise NotATextFileError("Binary file - can't edit here")
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError:
            raise NotATextFileError("Not a UTF-8 text file") from None
        self._crlf[self._paths.relative(path)] = "\r\n" in text
        return FileContent(path=rel, text=text.replace("\r\n", "\n"), mtime_ns=mtime)

    def mtime_ns(self, rel: str) -> int:
        try:
            return self._fs.mtime_ns(self._paths.resolve(rel))
        except FileNotFoundError:
            raise FileMissingError() from None

    # ---------------------------------------------------------------- commands
    def write(self, rel: str, text: str) -> int:
        """Save text (with "\n" endings) to the file. Returns the new mtime."""
        path = self._paths.resolve(rel)
        if len(text.encode("utf-8")) > self._max_bytes:
            raise FileTooLargeError("File is too large")
        if self._crlf.get(self._paths.relative(path)):
            text = text.replace("\n", "\r\n")
        return self._fs.write_text(path, text)

    def create_if_missing(self, rel: str) -> None:
        if self._fs.touch(self._paths.resolve(rel)):
            log.info("created %s", rel)

    def make_folder(self, rel: str) -> str:
        """Create an empty folder (and missing parents). Returns its relative path."""
        path = self._paths.resolve(rel)
        if self._fs.exists(path):
            raise FolderAlreadyExistsError() if not self._fs.is_file(path) else FileAlreadyExistsError()
        try:
            self._fs.make_dir(path)
        except FileExistsError:
            raise FolderAlreadyExistsError() from None
        rel = self._paths.relative(path)
        log.info("made folder %s", rel)
        return rel

    def rename(self, src_rel: str, dst_rel: str) -> str:
        """Rename or move a file inside the project. Returns the new relative path."""
        src = self._paths.resolve(src_rel)
        dst = self._paths.resolve(dst_rel)
        if not self._fs.is_file(src):
            raise FileMissingError()
        # resolve() returns the on-disk spelling on Windows, which would turn a
        # case-only rename (foo.py -> Foo.py) into a no-op. Keep the requested name.
        dst = dst.with_name(Path(dst_rel).name)

        old, new = self._paths.relative(src), self._paths.relative(dst)
        if old == new:
            raise SameNameError()
        if self._fs.exists(dst) and not self._fs.is_same_file(src, dst):
            raise FileAlreadyExistsError()
        self._fs.move(src, dst)

        if old in self._crlf:
            self._crlf[new] = self._crlf.pop(old)
        log.info("renamed %s -> %s", old, new)
        return new

    def delete(self, rel: str) -> str:
        """Delete a file (never a folder) inside the project. Returns its relative path."""
        path = self._paths.resolve(rel)
        if not self._fs.is_file(path):
            raise FileMissingError()
        try:
            self._fs.delete(path)
        except FileNotFoundError:
            raise FileMissingError() from None
        rel = self._paths.relative(path)
        self._crlf.pop(rel, None)
        log.info("deleted %s", rel)
        return rel
