"""The sync protocol end to end: real server, real WebSocket client, real files."""
from __future__ import annotations

import asyncio
import json
import os
import time
import unittest

import websockets

from config import AGENT_DIR, AGENT_VERSION
from modules.sync.events import PROTOCOL_VERSION
from tests.api.server import LiveServer
from tests.helpers import TempProjectCase

TOKEN = "test-token"
PROTOCOL_DIR = AGENT_DIR.parent.parent / "packages" / "protocol"


class WebSocketTest(TempProjectCase, unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.settings = self.settings.with_overrides(poll_seconds=0.05)
        self.server = LiveServer(self.settings, TOKEN).__enter__()
        self.addCleanup(self.server.__exit__)

    async def asyncSetUp(self) -> None:
        self.ws = await websockets.connect(self.server.ws)
        self.hello = await self.recv()           # the agent always speaks first

    async def asyncTearDown(self) -> None:
        await self.ws.close()

    async def send(self, message: dict) -> None:
        await self.ws.send(json.dumps(message))

    async def recv(self) -> dict:
        return json.loads(await asyncio.wait_for(self.ws.recv(), timeout=3))

    async def request(self, message: dict) -> dict:
        await self.send(message)
        return await self.recv()

    async def test_hello_is_the_first_frame(self) -> None:
        self.assertEqual(self.hello, {"type": "hello", "protocol": PROTOCOL_VERSION,
                                      "agent": AGENT_VERSION, "root": self.root.name})

    async def test_hello_matches_the_schema(self) -> None:
        schema = json.loads((PROTOCOL_DIR / "events.schema.json").read_text(encoding="utf-8"))["$defs"]["Hello"]
        self.assertEqual(set(self.hello), set(schema["properties"]))
        self.assertLessEqual(set(schema["required"]), set(self.hello))
        self.assertRegex(self.hello["protocol"], schema["properties"]["protocol"]["pattern"])

    async def test_every_connection_gets_its_own_hello(self) -> None:
        async with websockets.connect(self.server.ws) as second:
            first = json.loads(await asyncio.wait_for(second.recv(), timeout=3))
        self.assertEqual(first["type"], "hello")

    async def test_wrong_token_is_rejected(self) -> None:
        with self.assertRaises(websockets.exceptions.InvalidStatus):
            await websockets.connect(f"ws://127.0.0.1:{self.server.port}/ws?t=wrong")

    async def versioned(self) -> dict:
        """The next event without its version label, which must be there."""
        event = await self.recv()
        self.assertTrue(event.pop("base"))
        return event

    async def test_edit_round_trip(self) -> None:
        self.make_file("a.py", b"print(1)\r\n")
        await self.send({"type": "open", "path": "a.py"})
        self.assertEqual(await self.versioned(), {"type": "opened", "path": "a.py", "content": "print(1)\n"})
        await self.send({"type": "write", "path": "a.py", "content": "print(2)\n", "seq": 1})
        self.assertEqual(await self.versioned(), {"type": "ack", "path": "a.py", "seq": 1})
        self.assertEqual((self.root / "a.py").read_bytes(), b"print(2)\r\n")

        path = self.root / "a.py"
        path.write_bytes(b"from_pc\r\n")
        os.utime(path, (time.time() + 5,) * 2)
        self.assertEqual(await self.versioned(), {"type": "external", "path": "a.py", "content": "from_pc\n"})

    async def test_edits_on_both_sides_are_merged(self) -> None:
        self.make_file("a.py", b"one\ntwo\nthree\n")
        opened = await self.request({"type": "open", "path": "a.py"})
        # Same mtime, so the watcher stays quiet and the next event is the ack.
        path, stat = self.root / "a.py", (self.root / "a.py").stat()
        path.write_bytes(b"one\ntwo\nTHREE\n")
        os.utime(path, ns=(stat.st_atime_ns, stat.st_mtime_ns))
        ack = await self.request({"type": "write", "path": "a.py", "content": "ONE\ntwo\nthree\n", "seq": 1,
                                  "base": opened["base"], "saved": opened["base"], "client": "phone"})
        while ack["type"] == "external":                # the watcher was quicker
            ack = await self.recv()
        self.assertEqual((ack["type"], ack["content"], ack["conflicts"]), ("ack", "ONE\ntwo\nTHREE\n", 0))
        self.assertEqual(path.read_bytes(), b"ONE\ntwo\nTHREE\n")

    async def test_rename_keeps_message_order(self) -> None:
        """A write sent just before a rename lands under the old name, then the file moves."""
        self.make_file("a.py", b"v1")
        await self.request({"type": "open", "path": "a.py"})
        await self.send({"type": "write", "path": "a.py", "content": "v2", "seq": 5})
        await self.send({"type": "rename", "path": "a.py", "to": "src/main.py"})

        self.assertEqual(await self.versioned(), {"type": "ack", "path": "a.py", "seq": 5})
        self.assertEqual(await self.recv(), {"type": "renamed", "from": "a.py", "to": "src/main.py"})
        self.assertEqual((self.root / "src/main.py").read_text(), "v2")
        self.assertFalse((self.root / "a.py").exists())

        await self.send({"type": "write", "path": "src/main.py", "content": "stale", "seq": 4})
        self.assertEqual(await self.request({"type": "ping"}), {"type": "pong"})   # stale write got no ack

    async def test_delete_keeps_message_order(self) -> None:
        """A write sent just before a delete is saved first; then the file is gone."""
        self.make_file("a.py", b"v1")
        await self.request({"type": "open", "path": "a.py"})
        await self.send({"type": "write", "path": "a.py", "content": "v2", "seq": 1})
        await self.send({"type": "delete", "path": "a.py"})

        self.assertEqual(await self.versioned(), {"type": "ack", "path": "a.py", "seq": 1})
        self.assertEqual(await self.recv(), {"type": "deleted", "path": "a.py"})
        self.assertFalse((self.root / "a.py").exists())

    async def test_mkdir_makes_an_empty_folder(self) -> None:
        self.assertEqual(await self.request({"type": "mkdir", "path": "leet/arrays"}), {"type": "made", "path": "leet/arrays"})
        self.assertTrue((self.root / "leet/arrays").is_dir())

    async def test_errors_carry_op_and_code(self) -> None:
        self.make_file("a.py")
        self.make_file("b.py")
        cases = [
            ({"type": "rename", "path": "a.py", "to": "b.py"}, "rename", "conflict"),
            ({"type": "rename", "path": "a.py", "to": "../x.py"}, "rename", "invalid"),
            ({"type": "rename", "path": "a.py", "to": None}, "rename", "invalid"),
            ({"type": "delete", "path": "missing.py"}, "delete", "not_found"),
            ({"type": "delete", "path": "../x.py"}, "delete", "invalid"),
            ({"type": "open", "path": "missing.py"}, "open", "not_found"),
            ({"type": "mkdir", "path": "a.py"}, "mkdir", "conflict"),
            ({"type": "mkdir", "path": "../x"}, "mkdir", "invalid"),
            ({"type": "write", "path": "a.py", "content": "x", "seq": "1"}, "write", "invalid"),
        ]
        for message, op, code in cases:
            with self.subTest(message=message):
                reply = await self.request(message)
                self.assertEqual((reply["type"], reply.get("op"), reply["code"]), ("error", op, code))

    async def test_garbage_does_not_kill_the_connection(self) -> None:
        await self.ws.send("not json")
        self.assertEqual((await self.recv())["message"], "Malformed message")
        self.assertIn("Unknown message type", (await self.request({"type": "nope"}))["message"])
        await self.ws.send("[1, 2]")
        self.assertIn("Unknown message type", (await self.recv())["message"])
        self.assertEqual(await self.request({"type": "ping"}), {"type": "pong"})
