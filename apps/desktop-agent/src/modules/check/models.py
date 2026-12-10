"""What a syntax check finds: one problem the compiler reported, on a line of the file."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

Severity = Literal["error", "warning", "info"]


@dataclass(frozen=True)
class Diagnostic:
    #: 1-based, like the compiler and the editor's status bar.
    line: int
    #: 1-based; 1 when the compiler named no column.
    column: int
    severity: Severity
    message: str


@dataclass(frozen=True)
class CheckResult:
    #: The compiler that checked it, e.g. "g++".
    checker: str
    diagnostics: list[Diagnostic]
