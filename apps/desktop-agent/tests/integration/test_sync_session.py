"""SyncSession + FileService + real disk, without the network."""
from __future__ import annotations

import os
import time

from modules.sync.service import SyncService
from tests.helpers import TempProjectCase


class SyncSessionTest(TempProjectCase):
    def setUp(self) -> None:
        super().setUp()
        self.sync = SyncService(self.file_service(), agent_version="test")
        self.session = self.sync.new_session()

    def touch_later(self, rel: str, content: bytes) -> None:
        """Change a file as the PC would, with a clearly newer mtime."""
        path = self.root / rel
        path.write_bytes(content)
        future = time.time() + 5
        os.utime(path, (future, future))

    def test_hello_names_the_protocol_agent_and_project(self) -> None:
        self.assertEqual(self.session.hello(),
                         {"type": "hello", "protocol": "0.7", "agent": "test", "root": self.root.name})

    def test_open_create_write_and_ack(self) -> None:
        opened = self.session.open("new/file.py", create=True)
        self.assertEqual(opened, opened | {"type": "opened", "path": "new/file.py", "content": ""})

        ack = self.session.write("new/file.py", "x = 1\n", 1)
        self.assertEqual(ack, ack | {"type": "ack", "path": "new/file.py", "seq": 1})
        self.assertNotIn("content", ack)
        self.assertEqual((self.root / "new/file.py").read_text(), "x = 1\n")

    def test_stale_writes_are_dropped(self) -> None:
        self.make_file("a.py")
        self.session.open("a.py")
        self.session.write("a.py", "newest", 5)
        self.assertIsNone(self.session.write("a.py", "older", 4))
        self.assertIsNone(self.session.write("a.py", "same seq", 5))
        self.assertEqual((self.root / "a.py").read_text(), "newest")

    def test_own_writes_are_not_reported_as_pc_changes(self) -> None:
        self.make_file("a.py")
        self.session.open("a.py")
        self.session.write("a.py", "from phone", 1)
        self.assertIsNone(self.session.check_external())

    def test_pc_changes_are_reported_once(self) -> None:
        self.make_file("a.py", b"v1\r\n")
        self.session.open("a.py")
        self.touch_later("a.py", b"v2\r\n")

        event = self.session.check_external()
        self.assertEqual(event, event | {"type": "external", "path": "a.py", "content": "v2\n"})
        self.assertIsNone(self.session.check_external())

    def test_nothing_is_watched_after_close(self) -> None:
        self.make_file("a.py", b"v1")
        self.session.open("a.py")
        self.session.close()
        self.touch_later("a.py", b"v2")
        self.assertIsNone(self.session.check_external())

    def test_renaming_the_open_file_moves_seq_and_watching(self) -> None:
        self.make_file("a.py", b"v1")
        self.session.open("a.py")
        self.session.write("a.py", "v2", 5)

        self.assertEqual(self.session.rename("a.py", "src/b.py"),
                         {"type": "renamed", "from": "a.py", "to": "src/b.py"})
        self.assertEqual(self.session.open_path, "src/b.py")
        self.assertIsNone(self.session.write("src/b.py", "stale", 4))       # seq carried over
        self.assertIsNone(self.session.check_external())                     # rename is not an edit

        self.touch_later("src/b.py", b"from pc")
        self.assertEqual(self.session.check_external()["content"], "from pc")

    def test_deleting_the_open_file_stops_watching(self) -> None:
        self.make_file("a.py", b"v1")
        self.session.open("a.py")
        self.session.write("a.py", "v2", 5)

        self.assertEqual(self.session.delete("a.py"), {"type": "deleted", "path": "a.py"})
        self.assertFalse((self.root / "a.py").exists())
        self.assertIsNone(self.session.open_path)
        self.touch_later("a.py", b"recreated on pc")
        self.assertIsNone(self.session.check_external())
