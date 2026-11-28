"""
Running code from the phone. Starting and stopping go over the WebSocket (see sync.py, which
hands run.* messages here) because output streams back; history is plain HTTP under /api/run.

The history endpoints are async on purpose, unlike /api/git: run state only changes on the event
loop, so reading it there never sees a run half way through an update.
"""
from __future__ import annotations

import asyncio
from collections.abc import Callable
from typing import Any

import pydantic
from fastapi import APIRouter, Depends

from api.dependencies import Services, get_services, require_token
from api.schemas.terminal import RunOut, RunsOut, RunStartMessage, RunStopMessage, RunWithOutputOut, run_message
from core.errors import NotFoundError
from core.logging import get_logger
from modules.sync import events
from modules.terminal import events as run_events
from modules.terminal.models import RunRequest
from modules.terminal.service import TerminalService

router = APIRouter(prefix="/api/run", tags=["run"], dependencies=[Depends(require_token)])
log = get_logger(__name__)

Event = dict[str, Any]

# A start can wait minutes for approval: it runs as its own task, kept here so it isn't
# garbage collected half way, and not tied to the socket that asked (runs outlive it).
_starts: set[asyncio.Task[None]] = set()


@router.get("/runs", response_model=RunsOut)
async def history(services: Services = Depends(get_services)) -> RunsOut:
    return RunsOut(runs=[RunOut.of(run) for run in services.terminal.history()])


@router.get("/runs/{run_id}", response_model=RunWithOutputOut)
async def get(run_id: str, services: Services = Depends(get_services)) -> RunWithOutputOut:
    run = services.terminal.get(run_id)
    if run is None:
        raise NotFoundError("No such run")
    return RunWithOutputOut.of(run)


def handle_message(terminal: TerminalService, data: dict[str, Any], client: str,
                   reply: Callable[[Event], None]) -> Event | None:
    """One run.* message from a phone. Returns an error to send back at once, if any; a refused
    start's run.exit comes later through `reply`."""
    kind = data.get("type")
    try:
        message = run_message.validate_python(data)
    except pydantic.ValidationError:
        return events.error(f"Bad {kind} message", code="invalid", op=str(kind))

    if isinstance(message, RunStopMessage):
        terminal.stop(message.id)
        return None

    assert isinstance(message, RunStartMessage)
    request = RunRequest(id=message.id, kind=message.kind, path=message.path, command=message.command,
                         cwd=message.cwd)

    async def start() -> None:
        try:
            refused = await terminal.start(request, client)
        except Exception:                          # a bug: still answer, so the phone isn't left waiting
            log.exception("run.start failed")
            refused = run_events.exit(request.id, "failed", message="The agent couldn't start it", error="error")
        if refused is not None:
            reply(refused)

    task = asyncio.create_task(start())
    _starts.add(task)
    task.add_done_callback(_starts.discard)
    return None
