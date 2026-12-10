from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from modules.check.models import CheckResult


class CheckIn(BaseModel):
    path: str = Field(min_length=1)     # project-relative; picks the language and the folder
    text: str                           # what the editor shows, checked instead of the file on disk


class DiagnosticOut(BaseModel):
    line: int
    column: int
    severity: Literal["error", "warning", "info"]
    message: str


class CheckOut(BaseModel):
    checker: str
    diagnostics: list[DiagnosticOut]

    @classmethod
    def of(cls, result: CheckResult) -> CheckOut:
        return cls(checker=result.checker, diagnostics=[
            DiagnosticOut(line=d.line, column=d.column, severity=d.severity, message=d.message)
            for d in result.diagnostics
        ])
