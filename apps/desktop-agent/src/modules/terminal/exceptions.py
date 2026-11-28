"""Why a run couldn't start. Each `code` is a run.exit `error` (PROTOCOL.md, "Running code")."""
from __future__ import annotations

from core.errors import AppError, ConflictError


class RunBusy(ConflictError):
    code = "busy"

    def __init__(self) -> None:
        super().__init__("Something is already running on the PC: stop it first")


class RunBlocked(AppError):
    code = "blocked"

    def __init__(self, command: str) -> None:
        super().__init__(f"{command} is blocked on this PC")


class ProgramMissing(AppError):
    """The program to run isn't installed (or isn't on the PATH)."""
    code = "not_found"

    def __init__(self, name: str) -> None:
        super().__init__(f"{name} isn't installed on the PC (or isn't on its PATH)")
