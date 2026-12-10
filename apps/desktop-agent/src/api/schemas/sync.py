"""
Messages the phone sends over the WebSocket. Mirrors the "Phone -> agent" table in
packages/protocol/PROTOCOL.md and events.schema.json. Unknown extra fields are
ignored, so an older agent keeps working with a newer phone.
"""
from __future__ import annotations

from typing import Annotated, Literal, Union

from pydantic import BaseModel, Field, StrictBool, StrictInt, StrictStr, TypeAdapter


class OpenMessage(BaseModel):
    type: Literal["open"]
    path: StrictStr
    create: StrictBool = False
    resume: StrictBool = False      # re-opening after a reconnect


class WriteMessage(BaseModel):
    type: Literal["write"]
    path: StrictStr
    content: StrictStr
    seq: StrictInt
    base: StrictStr | None = None       # version the phone started from (protocol 0.3)
    saved: StrictStr | None = None      # version the agent last confirmed
    client: StrictStr | None = None     # one running phone app, across reconnects


class RenameMessage(BaseModel):
    type: Literal["rename"]
    path: StrictStr
    to: StrictStr


class DeleteMessage(BaseModel):
    type: Literal["delete"]
    path: StrictStr


class MkdirMessage(BaseModel):
    type: Literal["mkdir"]
    path: StrictStr


class CloseMessage(BaseModel):
    type: Literal["close"]


class PingMessage(BaseModel):
    type: Literal["ping"]


ClientMessage = Annotated[
    Union[OpenMessage, WriteMessage, RenameMessage, DeleteMessage, MkdirMessage, CloseMessage, PingMessage],
    Field(discriminator="type"),
]
MESSAGE_TYPES = frozenset({"open", "write", "rename", "delete", "mkdir", "close", "ping"})

client_message = TypeAdapter(ClientMessage)
