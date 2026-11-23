"""
Live sync between the phone and the project folder.

SyncService is app-wide: it remembers what text was last exchanged with a phone
for each file, so a PC-side change can be told apart from the phone's own write.

SyncSession is one phone connection:
- which file the phone has open, and its last-seen mtime
- the newest `seq` written per file. `seq` only grows on the phone, so a
  write with an older seq arrived out of order and is dropped.

Conflicts: the phone wins (last write wins). See PROTOCOL.md.
"""
from __future__ import annotations

import time

from core.errors import AppError
from core.logging import get_logger
from core.security import content_hash
from modules.files.service import FileService
from modules.sync import events
from modules.sync.events import Event

log = get_logger(__name__)


class SyncService:
    def __init__(self, files: FileService, *, agent_version: str):
        self.files = files
        self.agent_version = agent_version
        self._known: dict[str, str] = {}     # rel path -> hash of the text the phone has

    def new_session(self) -> SyncSession:
        return SyncSession(self)

    def remember(self, rel: str, text: str) -> None:
        self._known[rel] = content_hash(text)

    def is_known(self, rel: str, text: str) -> bool:
        return self._known.get(rel) == content_hash(text)

    def moved(self, old: str, new: str) -> None:
        if old in self._known:
            self._known[new] = self._known.pop(old)

    def forget(self, rel: str) -> None:
        self._known.pop(rel, None)


class SyncSession:
    def __init__(self, service: SyncService):
        self._sync = service
        self._files = service.files
        self.open_path: str | None = None
        self._open_mtime: int | None = None
        self._last_seq: dict[str, int] = {}

    def hello(self) -> Event:
        return events.hello(self._sync.agent_version, self._files.root_name)

    # --------------------------------------------------------------- requests
    def open(self, path: str, *, create: bool = False) -> Event:
        if create:
            self._files.create_if_missing(path)
        content = self._files.read(path)
        self._sync.remember(path, content.text)
        self.open_path, self._open_mtime = path, content.mtime_ns
        log.info("open %s", path)
        return events.opened(path, content.text)

    def close(self) -> None:
        self.open_path, self._open_mtime = None, None

    def write(self, path: str, content: str, seq: int) -> Event | None:
        """Save the phone's text. Returns None for a stale (out-of-order) write."""
        if seq <= self._last_seq.get(path, 0):
            return None
        started = time.perf_counter()
        mtime = self._files.write(path, content)
        self._sync.remember(path, content)
        self._last_seq[path] = seq
        if path == self.open_path:
            self._open_mtime = mtime            # our own write is not a "PC-side change"
        log.info("write %s (%d chars, %.1f ms)", path, len(content), (time.perf_counter() - started) * 1000)
        return events.ack(path, seq)

    def rename(self, path: str, to: str) -> Event:
        new = self._files.rename(path, to)
        self._sync.moved(path, new)
        if path in self._last_seq:
            self._last_seq[new] = self._last_seq.pop(path)   # the phone keeps counting seq for the new name
        if self.open_path == path:
            self.open_path, self._open_mtime = new, self._files.mtime_ns(new)
        return events.renamed(path, new)

    def delete(self, path: str) -> Event:
        self._files.delete(path)
        self._sync.forget(path)
        self._last_seq.pop(path, None)
        if self.open_path == path:
            self.close()                        # nothing left to watch
        return events.deleted(path)

    # --------------------------------------------------------------- watching
    def check_external(self) -> Event | None:
        """If the open file changed on the PC, return an `external` event for the phone."""
        path = self.open_path
        if not path:
            return None
        try:
            mtime = self._files.mtime_ns(path)
            if mtime == self._open_mtime:
                return None
            self._open_mtime = mtime
            text = self._files.read(path).text
        except (OSError, AppError):
            return None                         # mid-save, deleted, became binary... check again next tick
        if self._sync.is_known(path, text):
            return None
        self._sync.remember(path, text)
        log.info("PC-side change -> phone: %s", path)
        return events.external(path, text)
