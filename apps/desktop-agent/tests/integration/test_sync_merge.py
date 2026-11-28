"""Phone and PC editing the same file: nothing may get lost."""
from __future__ import annotations

from modules.sync.service import SyncService
from tests.helpers import TempProjectCase

BASE = "one\ntwo\nthree\nfour\nfive\n"


class Phone:
    """What the phone app does with versions (features/editor/store.ts)."""

    def __init__(self, sync: SyncService, client: str = "phone-1"):
        self.client, self.seq = client, 0
        self.reconnect(sync)

    def reconnect(self, sync: SyncService) -> None:
        self.session = sync.new_session()

    def open(self) -> None:
        event = self.session.open("a.py")
        self.text, self.base, self.saved = event["content"], event["base"], event["base"]

    def type(self, text: str) -> dict:
        self.text, self.seq = text, self.seq + 1
        return self.send()

    def send(self) -> dict:
        return self.session.write("a.py", self.text, self.seq, base=self.base, saved=self.saved, client=self.client)

    def take(self, event: dict) -> None:
        """Handle an ack or external with nothing typed since."""
        if "content" in event:
            self.text, self.base = event["content"], event["base"]
        self.saved = event["base"]


class SyncMergeTest(TempProjectCase):
    def setUp(self) -> None:
        super().setUp()
        self.file = self.make_file("a.py", BASE)
        self.sync = SyncService(self.file_service(), agent_version="test")
        self.phone = Phone(self.sync)
        self.phone.open()

    def disk(self) -> str:
        return self.file.read_bytes().decode()

    def pc(self, text: str) -> None:
        self.file.write_bytes(text.encode())

    def test_plain_typing_is_never_a_conflict(self) -> None:
        text = BASE
        for ch in "hello":                              # no ack processed in between
            text = text.replace("two", "two" + ch, 1)
            self.assertNotIn("content", self.phone.type(text))
        self.assertEqual(self.disk(), text)

    def test_late_acks_while_typing(self) -> None:
        first = self.phone.type(BASE.replace("two", "two1"))
        self.phone.type(BASE.replace("two", "two12"))
        self.phone.take(first)                          # the ack of 1 arrives after 2 was sent
        self.assertNotIn("content", self.phone.type(BASE.replace("two", "two123")))
        self.assertEqual(self.disk(), BASE.replace("two", "two123"))

    def test_simultaneous_edits_to_different_lines(self) -> None:
        self.pc(BASE.replace("five", "FIVE"))
        ack = self.phone.type(BASE.replace("one", "ONE"))
        both = BASE.replace("one", "ONE").replace("five", "FIVE")
        self.assertEqual((ack["content"], ack["conflicts"]), (both, 0))
        self.assertEqual(self.disk(), both)
        self.phone.take(ack)
        self.assertNotIn("content", self.phone.type(both + "six\n"))
        self.assertIsNone(self.phone.session.check_external())

    def test_same_line_keeps_both_and_can_be_resolved(self) -> None:
        self.pc(BASE.replace("two", "from pc"))
        ack = self.phone.type(BASE.replace("two", "from phone"))
        self.assertEqual(ack["conflicts"], 1)
        self.assertIn("<<<<<<< phone\nfrom phone\n=======\nfrom pc\n>>>>>>> PC\n", self.disk())
        self.phone.take(ack)
        resolved = BASE.replace("two", "resolved")
        self.assertNotIn("content", self.phone.type(resolved))
        self.assertEqual(self.disk(), resolved)

    def test_typing_on_through_a_conflict_does_not_pile_up_markers(self) -> None:
        self.pc(BASE.replace("two", "from pc"))
        for text in ("p", "ph", "pho", "phon", "phone"):
            ack = self.phone.type(BASE.replace("two", text))      # merges not adopted: still typing
        self.assertEqual(self.disk().count("<<<<<<<"), 1)
        self.assertIn("phone\n=======\nfrom pc", self.disk())
        self.assertEqual(ack["conflicts"], 1)

    def test_pc_edits_again_while_the_phone_types(self) -> None:
        self.pc(BASE.replace("five", "FIVE"))
        self.phone.type(BASE.replace("one", "ONE"))
        self.pc(self.disk().replace("four", "FOUR"))
        self.phone.type(BASE.replace("one", "ONE!"))
        for text in ("ONE!", "FOUR", "FIVE"):
            self.assertIn(text, self.disk())

    def test_offline_edits_merge_after_a_reconnect(self) -> None:
        self.phone.take(self.phone.type(BASE.replace("one", "ONE")))
        self.phone.reconnect(self.sync)
        self.pc(self.disk().replace("five", "FIVE"))
        ack = self.phone.type(BASE.replace("one", "ONE more"))
        self.assertEqual(ack["conflicts"], 0)
        self.assertEqual(self.disk(), BASE.replace("one", "ONE more").replace("five", "FIVE"))

    def test_ack_lost_with_the_connection(self) -> None:
        self.phone.type(BASE.replace("one", "ONE"))           # saved, but the ack never arrived
        self.phone.reconnect(self.sync)
        self.assertNotIn("content", self.phone.send())
        self.phone.type(BASE.replace("one", "ONE and more"))
        self.assertEqual(self.disk(), BASE.replace("one", "ONE and more"))

    def test_agent_restart_without_pc_edits(self) -> None:
        self.phone.take(self.phone.type(BASE.replace("one", "ONE")))
        self.phone.reconnect(SyncService(self.file_service(), agent_version="test"))
        self.assertNotIn("content", self.phone.type(BASE.replace("one", "ONE more")))

    def test_agent_restart_with_edits_on_both_sides_keeps_everything(self) -> None:
        self.pc(BASE.replace("two", "from pc"))
        self.phone.reconnect(SyncService(self.file_service(), agent_version="test"))
        self.phone.type(BASE.replace("two", "from phone"))
        self.assertIn("from pc", self.disk())
        self.assertIn("from phone", self.disk())

    def test_undo_on_the_pc_is_respected(self) -> None:
        self.phone.take(self.phone.type(BASE.replace("one", "ONE")))
        self.pc(BASE)
        self.phone.session._open_mtime = None                 # a newer mtime
        self.phone.take(self.phone.session.check_external())
        self.phone.type(BASE + "six\n")
        self.assertEqual(self.disk(), BASE + "six\n")

    def test_two_phones(self) -> None:
        other = Phone(self.sync, "phone-2")
        other.open()
        self.phone.type(BASE.replace("one", "ONE"))
        other.type(BASE.replace("five", "FIVE"))
        self.assertEqual(self.disk(), BASE.replace("one", "ONE").replace("five", "FIVE"))

    def test_crlf_files_stay_crlf(self) -> None:
        self.pc(BASE.replace("\n", "\r\n"))
        self.phone.open()
        self.pc(BASE.replace("five", "FIVE").replace("\n", "\r\n"))
        self.phone.type(BASE.replace("one", "ONE"))
        self.assertEqual(self.disk(), BASE.replace("one", "ONE").replace("five", "FIVE").replace("\n", "\r\n"))

    def test_renamed_while_editing(self) -> None:
        self.phone.type(BASE.replace("one", "ONE"))
        self.phone.session.rename("a.py", "b.py")
        ack = self.phone.session.write("b.py", BASE.replace("one", "ONE2"), 9, base=self.phone.base, client="phone-1")
        self.assertNotIn("content", ack)

    def test_deleted_on_the_pc_comes_back_with_the_phones_text(self) -> None:
        self.file.unlink()
        self.phone.type(BASE + "kept\n")
        self.assertEqual(self.disk(), BASE + "kept\n")

    def test_an_older_phone_still_replaces_the_file(self) -> None:
        self.pc("from pc")
        self.phone.session.write("a.py", "from phone", 99)
        self.assertEqual(self.disk(), "from phone")
