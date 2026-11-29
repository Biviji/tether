"""
run.* messages the phone sends over the WebSocket, and the /api/run replies
(PROTOCOL.md, "Running code" and "Run history").
"""
from __future__ import annotations

from typing import Annotated, Literal, Union

from pydantic import BaseModel, Field, StrictStr, TypeAdapter

from modules.terminal.models import Kind, Reason, Run, State

RunId = Annotated[StrictStr, Field(pattern=r"^[A-Za-z0-9_-]{1,64}$")]


# ------------------------------------------------------------------ WebSocket, phone -> agent
class RunStartMessage(BaseModel):
    type: Literal["run.start"]
    id: RunId
    kind: Kind
    path: StrictStr | None = Field(default=None, max_length=4096)
    command: StrictStr | None = Field(default=None, max_length=8192)
    cwd: StrictStr | None = Field(default=None, max_length=4096)


class RunStopMessage(BaseModel):
    type: Literal["run.stop"]
    id: RunId


RunMessage = Annotated[Union[RunStartMessage, RunStopMessage], Field(discriminator="type")]
RUN_TYPES = frozenset({"run.start", "run.stop"})

run_message = TypeAdapter(RunMessage)


# ------------------------------------------------------------------ HTTP replies
class RunOut(BaseModel):
    id: str
    kind: Kind
    command: str
    cwd: str
    state: State
    started: str
    duration: float | None
    reason: Reason | None
    code: int | None

    @classmethod
    def of(cls, run: Run) -> RunOut:
        duration = round(run.duration, 3) if run.duration is not None else None
        return cls(id=run.id, kind=run.kind, command=run.command, cwd=run.cwd, state=run.state,
                   started=run.started, duration=duration, reason=run.reason, code=run.code)


class RunWithOutputOut(RunOut):
    output: str
    at: int

    @classmethod
    def of(cls, run: Run) -> RunWithOutputOut:
        return cls(**RunOut.of(run).model_dump(), output=run.output, at=run.output_at)


class RunsOut(BaseModel):
    runs: list[RunOut]
