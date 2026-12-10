"""File errors. Each one maps to a core category, so the API can report a stable `code`."""
from __future__ import annotations

from core.errors import ConflictError, NotFoundError, UnsupportedError, ValidationError


class FileMissingError(NotFoundError):
    def __init__(self, message: str = "File not found"):
        super().__init__(message)


class FileAlreadyExistsError(ConflictError):
    def __init__(self, message: str = "A file with that name already exists"):
        super().__init__(message)


class FolderAlreadyExistsError(ConflictError):
    def __init__(self, message: str = "That folder already exists"):
        super().__init__(message)


class SameNameError(ValidationError):
    def __init__(self, message: str = "That's already the file's name"):
        super().__init__(message)


class FileTooLargeError(UnsupportedError):
    def __init__(self, message: str = "File is too large to edit on the phone"):
        super().__init__(message)


class NotATextFileError(UnsupportedError):
    """Binary, or not valid UTF-8."""
