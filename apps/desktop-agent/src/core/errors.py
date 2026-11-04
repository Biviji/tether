"""
Base error types shared by every layer.

An AppError's message is written for the user and is sent to the phone as-is.
Anything that is *not* an AppError is a bug or an OS problem; the API layer logs
it and sends a generic message instead.

`code` is a stable, machine-readable category the phone can switch on without
parsing the message.
"""
from __future__ import annotations


class AppError(Exception):
    code = "error"

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class ValidationError(AppError):
    """The request itself is wrong (bad path, bad message shape, ...)."""
    code = "invalid"


class NotFoundError(AppError):
    code = "not_found"


class ConflictError(AppError):
    """The request is valid but clashes with the current state (e.g. the name is taken)."""
    code = "conflict"


class UnsupportedError(AppError):
    """We understood the request but can't do it for this input (e.g. a binary file)."""
    code = "unsupported"
