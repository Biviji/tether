"""
The live-sync WebSocket. One connection = one phone = one SyncSession.

Messages are handled strictly in the order they arrive. The phone relies on this:
it sends pending writes before a rename or delete, so they land first.
"""
from __future__ import annotations

import asyncio
import json

import pydantic
from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect

from api.dependencies import Services, get_services
from api.schemas.sync import (
    MESSAGE_TYPES, CloseMessage, DeleteMessage, OpenMessage, PingMessage, RenameMessage, WriteMessage,
    client_message,
)
from core.errors import AppError
from core.logging import get_logger
from infrastructure.watcher.file_watcher import PollingWatcher
from modules.sync import events
from modules.sync.events import Event
from modules.sync.service import SyncSession

router = APIRouter(tags=["sync"])
log = get_logger(__name__)

POLICY_VIOLATION = 1008   # WebSocket close code for "not allowed"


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
    try:
        while True:
            reply = handle_raw(session, await ws.receive_text())
            if reply:
                await send(reply)
    except WebSocketDisconnect:
        pass
    finally:
        watcher.cancel()
        log.info("phone disconnected (%s, %d active)", client, services.connections.disconnected(client))


def handle_raw(session: SyncSession, raw: str) -> Event | None:
    """Parse and run one message. Every failure becomes an `error` event; nothing raises."""
    try:
        data = json.loads(raw)
    except ValueError:
        return events.error("Malformed message", code="invalid")
    kind = data.get("type") if isinstance(data, dict) else None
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
        case CloseMessage():
            session.close()
            return None
        case PingMessage():
            return events.pong()
    raise AssertionError(f"unhandled message {message!r}")   # schemas and this match must agree
