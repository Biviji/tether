"""
Live sync between the phone and the project folder.

SyncService is app-wide. It remembers the texts phones started from, so a write can be
merged with changes made on the PC meanwhile (merge.py), also after a reconnect.

SyncSession is one phone connection:
- which file the phone has open, its last-seen mtime and the text the phone knows
- the newest `seq` written per file. `seq` only grows on the phone, so a
  write with an older seq arrived out of order and is dropped.

The merge rules are described in PROTOCOL.md ("Merging").
"""
from __future__ import annotations

import secrets
import time
from collections import OrderedDict
from dataclasses import dataclass

from core.errors import AppError
from core.logging import get_logger
from core.security import content_hash
from modules.files.exceptions import FileMissingError
from modules.files.service import FileService
from modules.sync import events
from modules.sync.events import Event
from modules.sync.merge import MergeResult, merge

log = get_logger(__name__)

MAX_REMEMBERED = 64          # texts and phone writes kept for merging


@dataclass(frozen=True)
class PhoneWrite:
    """The last write of one phone to one file."""
    base: str                # the version the phone says it started from
    content: str             # what the phone sent
    on_disk: str             # what was saved: the content, or the merge
    merge_base: str | None = None      # inputs of that merge, to redo it with newer text
    merge_pc: str | None = None


class SyncService:
    def __init__(self, files: FileService, *, agent_version: str):
        self.files = files
        self.agent_version = agent_version
        self._boot = secrets.token_hex(4)          # versions of an earlier run are never mistaken for ours
        self._counter = 0
        self._texts: OrderedDict[str, str] = OrderedDict()                       # version -> text
        self._writes: OrderedDict[tuple[str, str], PhoneWrite] = OrderedDict()   # (path, client) -> write

    def new_session(self) -> SyncSession:
        return SyncSession(self)

    def version(self, text: str, *, keep: bool) -> str:
        """A new label for this text. `keep` the text if the phone may start editing from it."""
        self._counter += 1
        label = f"{content_hash(text)}.{self._boot}.{self._counter}"
        if keep:
            self._texts[label] = text
            while len(self._texts) > MAX_REMEMBERED:
                self._texts.popitem(last=False)
        return label

    def merge_write(self, path: str, content: str, pc: str, *,
                    base: str, saved: str | None, client: str) -> tuple[MergeResult, PhoneWrite]:
        """Combine a phone's write with the text on disk."""
        last = self._writes.get((path, client))
        if saved and saved.split(".")[0] == content_hash(pc):
            return MergeResult(content, 0), PhoneWrite(base, content, content)     # nobody else touched it

        start: str | None
        if last and last.base == base:
            # The phone kept typing on top of its own last write.
            if last.merge_pc is not None and pc == last.on_disk:
                start, pc = last.merge_base, last.merge_pc     # it hasn't seen that merge: redo it
            else:
                start = last.content
        else:
            start = self._texts.get(base)
        result = merge(start, content, pc)
        if result.text == content:
            return result, PhoneWrite(base, content, content)
        return result, PhoneWrite(base, content, result.text, start, pc)

    def remember_write(self, path: str, client: str, write: PhoneWrite) -> None:
        self._writes[(path, client)] = write
        self._writes.move_to_end((path, client))
        while len(self._writes) > MAX_REMEMBERED:
            self._writes.popitem(last=False)

    def moved(self, old: str, new: str) -> None:
        for path, client in [k for k in self._writes if k[0] == old]:
            self._writes[(new, client)] = self._writes.pop((path, client))

    def forget(self, rel: str) -> None:
        for key in [k for k in self._writes if k[0] == rel]:
            del self._writes[key]


class SyncSession:
    def __init__(self, service: SyncService):
        self._sync = service
        self._files = service.files
        self.open_path: str | None = None
        self._open_mtime: int | None = None
        self._open_text: str | None = None           # text of the open file this phone has been told about
        self._last_seq: dict[str, int] = {}

    def hello(self) -> Event:
        return events.hello(self._sync.agent_version, self._files.root_name)

    # --------------------------------------------------------------- requests
    def open(self, path: str, *, create: bool = False) -> Event:
        if create:
            self._files.create_if_missing(path)
        content = self._files.read(path)
        self.open_path, self._open_mtime, self._open_text = path, content.mtime_ns, content.text
        log.info("open %s", path)
        return events.opened(path, content.text, self._sync.version(content.text, keep=True))

    def close(self) -> None:
        self.open_path, self._open_mtime, self._open_text = None, None, None

    def write(self, path: str, content: str, seq: int, *, base: str | None = None,
              saved: str | None = None, client: str | None = None) -> Event | None:
        """
        Save the phone's text, merged with the PC's. Returns None for a stale (out-of-order)
        write. A phone older than protocol 0.3 sends no base: its text replaces the file.
        """
        if seq <= self._last_seq.get(path, 0):
            return None
        started = time.perf_counter()
        result = MergeResult(content, 0)
        record = None
        if base and client:
            try:
                pc = self._files.read(path).text
            except FileMissingError:
                pc = None                       # deleted on the PC: the phone's text brings it back
            if pc is None:
                record = PhoneWrite(base, content, content)
            else:
                result, record = self._sync.merge_write(path, content, pc, base=base, saved=saved, client=client)

        mtime = self._files.write(path, result.text)
        if record and client:
            self._sync.remember_write(path, client, record)
        self._last_seq[path] = seq
        if path == self.open_path:
            self._open_mtime, self._open_text = mtime, result.text    # our own write is not a "PC-side change"
        log.info("write %s (%d chars, %.1f ms%s)", path, len(result.text), (time.perf_counter() - started) * 1000,
                 f", merged, {result.conflicts} conflicts" if result.text != content else "")

        merged = result.text != content
        version = self._sync.version(result.text, keep=merged)
        return events.ack(path, seq, version, content=result.text if merged else None, conflicts=result.conflicts)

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

    def make_folder(self, path: str) -> Event:
        return events.made(self._files.make_folder(path))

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
            text = self._files.read(path).text
        except (OSError, AppError):
            return None                         # mid-save, deleted, became binary... check again next tick
        self._open_mtime = mtime
        if text == self._open_text:
            return None
        self._open_text = text
        log.info("PC-side change -> phone: %s", path)
        return events.external(path, text, self._sync.version(text, keep=True))
