"""
Checking code while it is being typed, with the PC's own compilers and interpreters (see
languages.py for which and how). The phone shows what they find on the lines it is about.
"""
from __future__ import annotations

from collections.abc import Callable

from core.errors import AppError, ValidationError
from infrastructure.process import runner
from modules.check import languages
from modules.check.models import CheckResult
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
        if len(text.encode("utf-8")) > MAX_TEXT_BYTES:
            raise ValidationError("The file is too big to check")
        plan = languages.plan(self.planner, path, text)
        try:
            done = self._capture(plan.argv, cwd=plan.cwd, env=self.planner.env, stdin=plan.stdin, timeout=TIMEOUT)
        except runner.LaunchFailed as exc:
            raise AppError(f"Couldn't start {plan.checker}: {exc}") from exc
        if done.code is None:
            raise CheckTimeout()
        return CheckResult(checker=plan.checker, diagnostics=plan.read(done.output))
