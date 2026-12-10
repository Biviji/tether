from __future__ import annotations

from pydantic import BaseModel


class FileListResponse(BaseModel):
    root: str           # project folder name
    files: list[str]    # project-relative paths, "/" separated
    folders: list[str]  # every listed folder, empty ones too (protocol 0.8)
