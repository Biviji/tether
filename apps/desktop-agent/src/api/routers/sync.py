"""
The live-sync WebSocket. One connection = one phone = one SyncSession.

Messages are handled strictly in the order they arrive. The phone relies on this:
it sends pending writes before a rename or delete, so they land first.

run.* messages are handed to the terminal router; run events reach this phone through its own
queue, so a phone on a slow link never holds up the others or the run itself.
"""
from __future__ import annotations

import asyncio
import json
from collections.abc import Callable

import pydantic
from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect

from api.dependencies import Services, get_services
from api.routers import terminal
from api.schemas.sync import (
    MESSAGE_TYPES, CloseMessage, DeleteMessage, MkdirMessage, OpenMessage, PingMessage, RenameMessage, WriteMessage,
    client_message,
)
from api.schemas.terminal import RUN_TYPES
from core.errors import AppError
from core.logging import get_logger
from infrastructure.watcher.file_watcher import PollingWatcher
from modules.sync import events
from modules.sync.events import Event
from modules.sync.service import SyncSession

router = APIRouter(tags=["sync"])
log = get_logger(__name__)

POLICY_VIOLATION = 1008   # WebSocket close code for "not allowed"
OUTPUT_BACKLOG = 200      # run events waiting for one phone, beyond which its run.output is skipped


@router.websocket("/ws")
async def sync_socket(ws: WebSocket, t: str = "", services: Services = Depends(get_services)) -> None:
    if not services.auth.is_authorized(t):
        await ws.close(code=POLICY_VIOLATION)
        return
    await ws.accept()

    client = f"{ws.client.host}:{ws.client.port}" if ws.client else "phone"
    log.info("phone connected (%s, %d active)", client, services.connections.connected(client))

    session = services.sync.new_session()

    async def send(event: Event) -> None:
        await ws.send_text(json.dumps(event))

    await send(session.hello())                  # always the first frame (PROTOCOL.md)

    async def push_pc_changes() -> None:
        event = session.check_external()
        if event:
            await send(event)

    watcher = asyncio.create_task(PollingWatcher(services.settings.poll_seconds).run(push_pc_changes))

    # Run events for this phone. A phone that can't keep up misses output chunks rather than
    # piling them up: the gap in `at` tells it to fetch the rest from /api/run/runs/{id}.
    outbox: asyncio.Queue[Event] = asyncio.Queue()

    def post(event: Event) -> None:
        if event.get("type") == "run.output" and outbox.qsize() >= OUTPUT_BACKLOG:
            return
        outbox.put_nowait(event)

    async def deliver() -> None:
        try:
            while True:
                await send(await outbox.get())
        except Exception:                        # the socket closed: the main loop notices too
            pass

    unsubscribe = services.terminal.subscribe(post)
    sender = asyncio.create_task(deliver())

    def run(data: dict) -> Event | None:
        return terminal.handle_message(services.terminal, data, client, post)

    try:
        while True:
            reply = handle_raw(session, await ws.receive_text(), run)
            if reply:
                await send(reply)
    except WebSocketDisconnect:
        pass
    finally:
        watcher.cancel()
        sender.cancel()
        unsubscribe()                            # a run it started keeps going
        log.info("phone disconnected (%s, %d active)", client, services.connections.disconnected(client))


def handle_raw(session: SyncSession, raw: str, run: Callable[[dict], Event | None] | None = None) -> Event | None:
    """Parse and run one message. Every failure becomes an `error` event; nothing raises.
    `run` takes the run.* messages."""
    try:
        data = json.loads(raw)
    except ValueError:
        return events.error("Malformed message", code="invalid")
    kind = data.get("type") if isinstance(data, dict) else None
    if kind in RUN_TYPES and run is not None:
        return run(data)
    if kind not in MESSAGE_TYPES:
        return events.error(f"Unknown message type: {kind}", code="invalid")

    try:
        message = client_message.validate_python(data)
    except pydantic.ValidationError:
        return events.error(f"Bad {kind} message", code="invalid", op=kind)

    try:
        return dispatch(session, message)
    except AppError as exc:
        log.warning("%s failed: %s", kind, exc.message)
        return events.error(exc.message, code=exc.code, op=kind)
    except OSError as exc:                       # permissions, disk full, locked file...
        log.warning("%s failed: %s", kind, exc)
        return events.error(str(exc), op=kind)


def dispatch(session: SyncSession, message: object) -> Event | None:
    match message:
        case OpenMessage(path=path, create=create):
            return session.open(path, create=create)
        case WriteMessage(path=path, content=content, seq=seq):
            return session.write(path, content, seq, base=message.base, saved=message.saved, client=message.client)
        case RenameMessage(path=path, to=to):
            return session.rename(path, to)
        case DeleteMessage(path=path):
            return session.delete(path)
        case MkdirMessage(path=path):
            return session.make_folder(path)
        case CloseMessage():
            session.close()
            return None
        case PingMessage():
            return events.pong()
    raise AssertionError(f"unhandled message {message!r}")   # schemas and this match must agree
