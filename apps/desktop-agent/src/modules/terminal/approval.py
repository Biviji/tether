"""
Asking the person at the PC whether a command from the phone may run. In Phase 2 the question
appears in the terminal the agent runs in; Phase 5 replaces this with the agent's own window.
"""
from __future__ import annotations

import asyncio
import threading
from dataclasses import dataclass
from enum import Enum
from typing import Protocol

from infrastructure.console.prompt import ConsolePrompt

APPROVAL_TIMEOUT = 120.0        # seconds; then it counts as denied


class Answer(Enum):
    ONCE = "once"
    ALWAYS = "always"           # and remember it for this project
    DENY = "deny"


@dataclass(frozen=True)
class ApprovalRequest:
    command: str
    folder: str                 # full path, so the person sees exactly where
    client: str                 # which phone asked
    can_remember: bool          # "always" is possible for this command


@dataclass(frozen=True)
class Approval:
    answer: Answer
    #: Why it was denied, for the phone.
    message: str = ""


class Approver(Protocol):
    async def ask(self, request: ApprovalRequest, cancel: threading.Event) -> Approval: ...


NO_TERMINAL = "Nobody can allow it: the agent on the PC isn't running in a terminal"


class ConsoleApprover:
    def __init__(self, prompt: ConsolePrompt, timeout: float = APPROVAL_TIMEOUT):
        self.prompt = prompt
        self.timeout = timeout

    async def ask(self, request: ApprovalRequest, cancel: threading.Event) -> Approval:
        if not self.prompt.interactive:
            return Approval(Answer.DENY, NO_TERMINAL)
        always = "  [a] always in this project" if request.can_remember else ""
        question = (
            f"\n  Your phone ({request.client}) wants to run:\n"
            f"      {request.command}\n"
            f"  in  {request.folder}\n"
            f"  Allow? [y] once{always}  [N] deny: "
        )
        line = await asyncio.to_thread(self.prompt.ask, question, self.timeout, cancel)
        if line is None:
            if cancel.is_set():
                return Approval(Answer.DENY, "Cancelled")
            if not self.prompt.interactive:            # its input ended while it asked
                return Approval(Answer.DENY, NO_TERMINAL)
            return Approval(Answer.DENY, f"Nobody answered on the PC within {self.timeout / 60:g} minutes")
        answer = parse_answer(line, can_remember=request.can_remember)
        if answer is Answer.DENY:
            self.prompt.say("  Denied.\n")
            return Approval(answer, "Denied on the PC")
        self.prompt.say("  Allowed, and remembered for this project.\n" if answer is Answer.ALWAYS else "  Allowed once.\n")
        return Approval(answer)


def parse_answer(line: str, *, can_remember: bool) -> Answer:
    word = line.strip().lower()
    if word in ("y", "yes"):
        return Answer.ONCE
    if word in ("a", "always") and can_remember:
        return Answer.ALWAYS
    return Answer.DENY          # Enter alone, a typo, anything else: the safe answer
