"""
Messages the agent sends to the phone (see packages/protocol/PROTOCOL.md and
events.schema.json). Built here so their shape is defined in exactly one place.
"""
from __future__ import annotations

from typing import Any

Event = dict[str, Any]

PROTOCOL_VERSION = "0.8"     # "<major>.<minor>", see the Versions section of PROTOCOL.md


def hello(agent: str, root: str) -> Event:
    """First frame on every connection: which protocol and agent the phone is talking to."""
    return {"type": "hello", "protocol": PROTOCOL_VERSION, "agent": agent, "root": root}


def opened(path: str, content: str, base: str) -> Event:
    return {"type": "opened", "path": path, "content": content, "base": base}


def ack(path: str, seq: int, base: str, *, content: str | None = None, conflicts: int = 0) -> Event:
    """That write is on disk. `content` is set when it was merged with changes from the PC."""
    event: Event = {"type": "ack", "path": path, "seq": seq, "base": base}
    if content is not None:
        event |= {"content": content, "conflicts": conflicts}
    return event


def external(path: str, content: str, base: str) -> Event:
    """The file changed on the PC, e.g. edited in PyCharm."""
    return {"type": "external", "path": path, "content": content, "base": base}


def renamed(old: str, new: str) -> Event:
    return {"type": "renamed", "from": old, "to": new}


def deleted(path: str) -> Event:
    return {"type": "deleted", "path": path}


def made(path: str) -> Event:
    """The new, empty folder is on disk."""
    return {"type": "made", "path": path}


def pong() -> Event:
    return {"type": "pong"}


def error(message: str, *, code: str = "error", op: str | None = None) -> Event:
    """`op` is the type of the request that failed, so the phone can match it up."""
    event: Event = {"type": "error", "code": code, "message": message}
    if op:
        event["op"] = op
    return event
