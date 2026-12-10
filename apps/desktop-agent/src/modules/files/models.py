from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class FileListing:
    root_name: str          # project folder name, shown as the title on the phone
    files: list[str]        # project-relative paths, "/" separated, sorted
    folders: list[str]      # every listed folder, empty ones too; same form, sorted


@dataclass(frozen=True)
class FileContent:
    path: str
    text: str               # always "\n" line endings, whatever is on disk
    mtime_ns: int
