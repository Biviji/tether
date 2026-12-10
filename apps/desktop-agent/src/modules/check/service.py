"""
Checking C and C++ while it is being typed: the compiler reads the editor's text (not the file
on disk, which may be a keystroke behind) with -fsyntax-only, so nothing is built or run and
nothing is written. The phone shows what it finds on the lines it is about.
"""
from __future__ import annotations

from collections.abc import Callable

from core.errors import AppError, ValidationError
from infrastructure.process import runner
from modules.check.models import CheckResult
from modules.check.parse import parse_diagnostics
from modules.terminal.commands import Planner

TIMEOUT = 10.0              # seconds; a check that takes longer isn't a quick check
MAX_TEXT_BYTES = 1_000_000


class CheckTimeout(AppError):
    code = "timeout"

    def __init__(self) -> None:
        super().__init__("The check took too long")


class CheckService:
    def __init__(self, planner: Planner, *, capture: Callable[..., runner.Captured] = runner.capture):
        self.planner = planner
        self._capture = capture

    def check(self, path: str, text: str) -> CheckResult:
        data = text.encode("utf-8")
        if len(data) > MAX_TEXT_BYTES:
            raise ValidationError("The file is too big to check")
        compiler, argv, cwd = self.planner.syntax_check(path)
        try:
            done = self._capture(argv, cwd=cwd, env=self.planner.env, stdin=data, timeout=TIMEOUT)
        except runner.LaunchFailed as exc:
            raise AppError(f"Couldn't start {compiler}: {exc}") from exc
        if done.code is None:
            raise CheckTimeout()
        return CheckResult(checker=compiler, diagnostics=parse_diagnostics(done.output))
