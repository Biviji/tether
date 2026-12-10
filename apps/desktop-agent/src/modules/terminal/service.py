"""
Running code from the phone: run a file, run the tests, run a typed command; stop; history.

Runs belong to the agent, not to a connection: a run keeps going while the phone is locked,
and every event goes to every subscriber (each connected phone). One run at a time.

Lives on the event loop. The runner reports from its own threads; those reports are handed
to the loop with call_soon_threadsafe, so all run state changes on one thread.
"""
from __future__ import annotations

import asyncio
import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

from core.errors import AppError, ValidationError
from core.logging import get_logger
from infrastructure.process import runner
from modules.terminal import events
from modules.terminal.approval import Answer, Approval, ApprovalRequest, Approver
from modules.terminal.commands import Planner
from modules.terminal.exceptions import RunBlocked, RunBusy
from modules.terminal.models import Plan, Reason, Run, RunRequest, Step
from modules.terminal.rules import Rules, Verdict

log = get_logger(__name__)

Event = events.Event
Subscriber = Callable[[Event], None]

MAX_HISTORY = 50
OUTPUT_LIMIT = 100_000      # characters of output kept per run, for a phone that reconnects
FLUSH_DELAY = 0.05          # seconds output is collected before it is sent: fewer, bigger frames


@dataclass
class _Live:
    """What only a run in progress has."""
    pending: list[str]
    flush: asyncio.TimerHandle | None = None
    cancel: threading.Event | None = None       # set to drop a waiting approval
    queue: list[Step] = field(default_factory=list)   # steps still to start, e.g. the program after its compiler
    cwd: Path | None = None
    launched: float | None = None                # when the first of several steps started


class TerminalService:
    def __init__(
        self,
        planner: Planner,
        rules: Rules,
        approver: Approver,
        *,
        timeout: float,
        start: Callable[..., runner.Process] = runner.start,
    ):
        self.planner = planner
        self.rules = rules
        self.approver = approver
        self.timeout = timeout
        self._start = start
        self._runs: OrderedDict[str, Run] = OrderedDict()
        self._active: Run | None = None
        self._live: dict[str, _Live] = {}
        self._subscribers: list[Subscriber] = []
        self._loop: asyncio.AbstractEventLoop | None = None

    # ------------------------------------------------------------------ subscribers
    def subscribe(self, send: Subscriber) -> Callable[[], None]:
        """`send` gets every run event, in order. It must not block. Returns unsubscribe."""
        self._subscribers.append(send)
        return lambda: self._subscribers.remove(send) if send in self._subscribers else None

    def _broadcast(self, event: Event) -> None:
        for send in list(self._subscribers):
            try:
                send(event)
            except Exception:                    # one broken phone must not stop the others
                log.exception("sending %s failed", event.get("type"))

    # ------------------------------------------------------------------ reading
    def history(self) -> list[Run]:
        return list(reversed(self._runs.values()))

    def get(self, run_id: str) -> Run | None:
        return self._runs.get(run_id)

    @property
    def active(self) -> Run | None:
        return self._active

    # ------------------------------------------------------------------ start
    async def start(self, request: RunRequest, client: str = "phone") -> Event | None:
        """Start a run. Returns a run.exit for the asking phone alone when it is refused
        straight away; everything else is broadcast."""
        self._loop = asyncio.get_running_loop()
        try:
            if request.id in self._runs:
                raise ValidationError("That run id was already used")
            if self._active is not None:
                raise RunBusy()
            plan = self.planner.plan(request)
            verdict = self._verdict(plan)
            if verdict is Verdict.BLOCK:
                raise RunBlocked(plan.command)
        except AppError as exc:
            reason: Reason = "blocked" if isinstance(exc, RunBlocked) else "failed"
            return events.exit(request.id, reason, message=exc.message, error=None if reason == "blocked" else exc.code)

        run = Run(id=request.id, kind=request.kind, command=plan.command, cwd=plan.cwd_label)
        self._remember(run)
        self._active = run
        live = self._live[run.id] = _Live(pending=[])

        if verdict is Verdict.ASK:
            live.cancel = threading.Event()
            self._broadcast(events.approval(run))
            log.info("run %s waits for approval: %s", run.id, run.command)
            try:
                approval = await self.approver.ask(
                    ApprovalRequest(plan.command, str(plan.cwd), client, self.rules.can_remember(plan.tokens)),
                    live.cancel,
                )
            except Exception:                    # never leave a run waiting for ever
                log.exception("asking for approval failed")
                approval = Approval(Answer.DENY, "The PC couldn't ask for approval")
            if run.state != "waiting":           # stopped on the phone meanwhile
                return None
            if approval.answer is Answer.DENY:
                self._finish(run, "denied", message=approval.message)
                return None
            if approval.answer is Answer.ALWAYS:
                try:
                    self.rules.saved.allow(plan.tokens)
                except OSError as exc:
                    log.warning("couldn't save the rule: %s", exc)

        self._launch(run, plan)
        return None

    def _verdict(self, plan: Plan) -> Verdict:
        """Blocked if any step is; allowed if every step is, or Tether made the plan itself."""
        verdicts = [self.rules.check(step.tokens, plan.cwd) for step in plan.steps]
        if Verdict.BLOCK in verdicts:
            return Verdict.BLOCK
        if plan.builtin or all(v is Verdict.ALLOW for v in verdicts):
            return Verdict.ALLOW
        return Verdict.ASK

    def _launch(self, run: Run, plan: Plan) -> None:
        live = self._live[run.id]
        live.queue = list(plan.steps)
        live.cwd = plan.cwd
        live.launched = time.monotonic() if len(plan.steps) > 1 else None
        if not self._step(run, live):
            return
        run.state = "running"
        log.info("run %s: %s (in %s)", run.id, run.command, run.cwd)
        self._broadcast(events.started(run))

    def _step(self, run: Run, live: _Live) -> bool:
        """Start the next step. False when it couldn't start (the run is then over)."""
        loop = self._loop
        assert loop is not None and live.cwd is not None
        step = live.queue.pop(0)
        try:
            run.process = self._start(
                step.argv,
                cwd=live.cwd,
                env=self.planner.env,
                timeout=self.timeout,
                on_output=lambda text: loop.call_soon_threadsafe(self._output, run, text),
                on_exit=lambda done: loop.call_soon_threadsafe(self._exited, run, done),
            )
        except runner.LaunchFailed as exc:
            self._finish(run, "failed", message=f"Couldn't start {step.tokens[0]}: {exc}", error="error")
            return False
        return True

    # ------------------------------------------------------------------ output and exit
    def _output(self, run: Run, text: str) -> None:
        live = self._live.get(run.id)
        if live is None:
            return
        live.pending.append(text)
        if live.flush is None:
            assert self._loop is not None
            live.flush = self._loop.call_later(FLUSH_DELAY, self._flush, run)

    def _flush(self, run: Run) -> None:
        live = self._live.get(run.id)
        if live is None or not live.pending:
            return
        if live.flush is not None:
            live.flush.cancel()
            live.flush = None
        data = "".join(live.pending)
        live.pending.clear()
        at = run.printed
        run.printed += len(data)
        run.output = (run.output + data)[-OUTPUT_LIMIT:]
        self._broadcast(events.output(run.id, data, at))

    def _exited(self, run: Run, done: runner.Exit) -> None:
        self._flush(run)                          # all output before the exit
        live = self._live.get(run.id)
        if live is not None and live.queue and done.reason == "exited" and done.code == 0:
            self._step(run, live)                 # compiled: now run it
            return
        duration = done.duration
        if live is not None and live.launched is not None:
            duration = time.monotonic() - live.launched     # all the steps, not just the last
        self._finish(run, done.reason, code=done.code, duration=duration)  # type: ignore[arg-type]

    def _finish(self, run: Run, reason: Reason, *, code: int | None = None, duration: float | None = None,
                message: str = "", error: str | None = None) -> None:
        live = self._live.pop(run.id, None)
        if live is not None and live.flush is not None:
            live.flush.cancel()
        run.state = "done"
        run.reason = reason
        run.code = code
        run.duration = duration if duration is not None else _since(run)
        run.process = None
        if self._active is run:
            self._active = None
        log.info("run %s %s%s", run.id, reason, f" with code {code}" if code is not None else "")
        self._broadcast(events.exit(run.id, reason, code=code, duration=run.duration, message=message, error=error))

    # ------------------------------------------------------------------ stop
    def stop(self, run_id: str) -> None:
        """Stop a run, or drop its waiting approval. A run that is over is left alone."""
        run = self._runs.get(run_id)
        if run is None or run.state == "done":
            return
        if run.state == "waiting":
            live = self._live.get(run.id)
            if live is not None and live.cancel is not None:
                live.cancel.set()
            self._finish(run, "stopped")
            return
        if run.process is not None:
            run.process.stop()                    # its exit arrives through _exited

    def stop_all(self) -> None:
        """The agent is shutting down: nothing it started keeps running."""
        for run in list(self._runs.values()):
            if run.state == "running" and run.process is not None:
                run.process.stop()
            elif run.state == "waiting":
                self.stop(run.id)

    def _remember(self, run: Run) -> None:
        self._runs[run.id] = run
        while len(self._runs) > MAX_HISTORY:
            oldest = next(iter(self._runs))
            if self._runs[oldest] is self._active:
                break
            del self._runs[oldest]



def _since(run: Run) -> float:
    return max(0.0, time.monotonic() - run.began)
