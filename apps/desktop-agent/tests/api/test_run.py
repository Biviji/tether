"""Running code end to end: real server, real WebSocket, real programs, and the /api/run history."""
from __future__ import annotations

import asyncio
import json
import unittest
import urllib.error
import urllib.request

import websockets

from config import AGENT_DIR
from tests.api.server import LiveServer
from tests.helpers import TempProjectCase

TOKEN = "test-token"
SCHEMA = json.loads((AGENT_DIR.parent.parent / "packages" / "protocol" / "events.schema.json").read_text(encoding="utf-8"))
DEFS = SCHEMA["$defs"]
SCHEMA_OF = {"run.approval": "RunApproval", "run.start": "RunStarted", "run.output": "RunOutput", "run.exit": "RunExit"}


class RunSocketTest(TempProjectCase, unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        super().setUp()
        rules = self.root.parent / f"{self.root.name}-rules.json"
        self.addCleanup(lambda: rules.unlink(missing_ok=True))
        self.settings = self.settings.with_overrides(rules_file=rules)
        self.server = LiveServer(self.settings, TOKEN).__enter__()
        self.addCleanup(self.server.__exit__)

    async def asyncSetUp(self) -> None:
        self.ws = await websockets.connect(self.server.ws)
        self.assertEqual((await self.recv())["type"], "hello")

    async def asyncTearDown(self) -> None:
        await self.ws.close()

    async def send(self, message: dict) -> None:
        await self.ws.send(json.dumps(message))

    async def recv(self, ws=None, timeout: float = 20) -> dict:
        return json.loads(await asyncio.wait_for((ws or self.ws).recv(), timeout=timeout))

    async def until_exit(self, ws=None) -> list[dict]:
        got = []
        while not got or got[-1]["type"] != "run.exit":
            got.append(await self.recv(ws))
        return got

    def http(self, path: str) -> tuple[int, dict]:
        try:
            with urllib.request.urlopen(f"{self.server.http}{path}?t={TOKEN}", timeout=5) as reply:
                return reply.status, json.loads(reply.read())
        except urllib.error.HTTPError as error:
            with error:
                return error.code, json.loads(error.read())

    def assertMatchesSchema(self, event: dict) -> None:
        schema = DEFS[SCHEMA_OF[event["type"]]]
        self.assertLessEqual(set(schema["required"]), set(event), event)
        self.assertLessEqual(set(event), set(schema["properties"]), event)

    async def test_run_a_file_and_read_it_back(self) -> None:
        self.make_file("hello.py", "print('hello from the PC')\n")
        await self.send({"type": "run.start", "id": "r1", "kind": "file", "path": "hello.py"})
        got = await self.until_exit()
        for event in got:
            self.assertMatchesSchema(event)
        self.assertEqual(got[0]["type"], "run.start")
        self.assertEqual((got[0]["command"], got[0]["cwd"]), ("python hello.py", "."))
        output = "".join(e["data"] for e in got if e["type"] == "run.output")
        self.assertIn("hello from the PC", output)
        self.assertEqual((got[-1]["reason"], got[-1]["code"]), ("exited", 0))

        status, history = self.http("/api/run/runs")
        self.assertEqual(status, 200)
        self.assertEqual([r["id"] for r in history["runs"]], ["r1"])
        self.assertNotIn("output", history["runs"][0])
        self.assertEqual(history["runs"][0]["state"], "done")
        status, run = self.http("/api/run/runs/r1")
        self.assertEqual((status, run["output"], run["at"]), (200, output, 0))
        status, missing = self.http("/api/run/runs/nope")
        self.assertEqual((status, missing["code"]), (404, "not_found"))

    async def test_every_phone_sees_the_run_and_it_outlives_the_one_that_started_it(self) -> None:
        self.make_file("slow.py", "import time\nprint('one', flush=True)\ntime.sleep(1.5)\nprint('two', flush=True)\n")
        async with websockets.connect(self.server.ws) as other:
            await self.recv(other)                                       # hello
            await self.send({"type": "run.start", "id": "s", "kind": "file", "path": "slow.py"})
            self.assertEqual((await self.recv(other))["type"], "run.start")
            await self.ws.close()                                        # the phone that asked goes away
            got = await self.until_exit(other)
        output = "".join(e["data"] for e in got if e["type"] == "run.output")
        self.assertIn("two", output)
        self.assertEqual(got[-1]["reason"], "exited")

    async def test_stop(self) -> None:
        self.make_file("forever.py", "import time\nprint('up', flush=True)\ntime.sleep(60)\n")
        await self.send({"type": "run.start", "id": "f", "kind": "file", "path": "forever.py"})
        self.assertEqual((await self.recv())["type"], "run.start")
        while (await self.recv())["type"] != "run.output":
            pass
        await self.send({"type": "run.stop", "id": "f"})
        got = await self.until_exit()
        self.assertEqual(got[-1]["reason"], "stopped")

    async def test_refusals_go_to_the_asking_phone(self) -> None:
        await self.send({"type": "run.start", "id": "b", "kind": "command", "command": "rm -rf /"})
        refused = await self.recv()
        self.assertMatchesSchema(refused)
        self.assertEqual((refused["type"], refused["id"], refused["reason"]), ("run.exit", "b", "blocked"))
        await self.send({"type": "run.start", "id": "m", "kind": "file", "path": "missing.py"})
        refused = await self.recv()
        self.assertEqual((refused["reason"], refused["error"]), ("failed", "not_found"))

    async def test_bad_run_messages(self) -> None:
        await self.send({"type": "run.start", "id": "has spaces", "kind": "file"})
        error = await self.recv()
        self.assertEqual((error["type"], error["code"], error["op"]), ("error", "invalid", "run.start"))
        await self.send({"type": "run.stop"})
        self.assertEqual((await self.recv())["op"], "run.stop")
        await self.send({"type": "run.stop", "id": "never-started"})     # ignored
        await self.send({"type": "ping"})
        self.assertEqual((await self.recv())["type"], "pong")

    def test_history_needs_the_token(self) -> None:
        with self.assertRaises(urllib.error.HTTPError) as caught:
            urllib.request.urlopen(f"{self.server.http}/api/run/runs", timeout=5)
        caught.exception.close()
        self.assertEqual(caught.exception.code, 403)


if __name__ == "__main__":
    unittest.main()
