"""
Periodic change checks. The watcher only decides *when* to look; the callback
decides what changed. Polling is simple and works the same on every OS and
network drive. An OS-event watcher (e.g. the `watchdog` package) can replace
this class later without touching the sync module.
"""
from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable

from core.logging import get_logger

log = get_logger(__name__)


class PollingWatcher:
    def __init__(self, interval_seconds: float):
        self.interval = interval_seconds

    async def run(self, check: Callable[[], Awaitable[None]]) -> None:
        """Call check() every interval until cancelled. A failing check is logged, not fatal."""
        while True:
            await asyncio.sleep(self.interval)
            try:
                await check()
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("watcher check failed")
