"""
run.* messages the agent sends to the phone (PROTOCOL.md, "Running code"), built in one place.
"""
from __future__ import annotations

from typing import Any

from modules.terminal.models import Reason, Run

Event = dict[str, Any]


def approval(run: Run) -> Event:
    return {"type": "run.approval", "id": run.id, "command": run.command, "cwd": run.cwd}


def started(run: Run) -> Event:
    return {"type": "run.start", "id": run.id, "command": run.command, "cwd": run.cwd, "started": run.started}


def output(run_id: str, data: str, at: int) -> Event:
    return {"type": "run.output", "id": run_id, "data": data, "at": at}


def exit(run_id: str, reason: Reason, *, code: int | None = None, duration: float = 0.0,
         message: str = "", error: str | None = None) -> Event:
    event: Event = {"type": "run.exit", "id": run_id, "reason": reason, "code": code, "duration": round(duration, 3)}
    if message:
        event["message"] = message
    if error:
        event["error"] = error
    return event
