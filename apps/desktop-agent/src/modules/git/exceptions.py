"""
Git errors. Each has a stable `code` the phone switches on (the git error codes in
PROTOCOL.md); the message says what to do next.
"""
from __future__ import annotations

from core.errors import AppError, ConflictError


class NotARepoError(AppError):
    code = "not_a_repo"

    def __init__(self, message: str = "This project isn't a git repository. Run git init on the PC to start one."):
        super().__init__(message)


class GitMissingError(AppError):
    code = "no_git"

    def __init__(self, message: str = "Git isn't installed on the PC."):
        super().__init__(message)


class NothingToCommitError(AppError):
    code = "nothing_to_commit"

    def __init__(self, message: str = "Nothing is staged. Stage the changes to commit first."):
        super().__init__(message)


class NoRemoteError(AppError):
    code = "no_remote"

    def __init__(self, message: str = "This repository has no remote. Add one on the PC (git remote add origin <url>)."):
        super().__init__(message)


class PushRejectedError(AppError):
    code = "rejected"

    def __init__(self, target: str):
        super().__init__(f"{target} has commits you don't have yet. Pull first, then push.")


class GitAuthError(AppError):
    code = "auth"

    def __init__(self, remote: str):
        super().__init__(f"Git couldn't sign in to {remote}. Push or pull once on the PC to save the login, then try again.")


class MergeConflictError(AppError):
    code = "merge_conflict"

    def __init__(self, files: int):
        what = "1 file" if files == 1 else f"{files} files"
        super().__init__(f"The pull stopped with conflicts in {what}. Fix them, then commit.")


class GitTimeoutError(AppError):
    code = "timeout"

    def __init__(self, seconds: float):
        super().__init__(f"Git didn't finish within {seconds:g} seconds. Check the PC's connection; "
                         "a push or pull may still have reached the remote.")


class GitCommandError(ConflictError):
    """Any other git failure, with git's own message."""
