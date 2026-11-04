from __future__ import annotations

import json
import urllib.error
import urllib.request

from tests.api.server import LiveServer
from tests.helpers import TempProjectCase

TOKEN = "test-token"


class HttpTest(TempProjectCase):
    def setUp(self) -> None:
        super().setUp()
        self.make_file("main.py", b"print(1)")
        self.server = LiveServer(self.settings, TOKEN).__enter__()
        self.addCleanup(self.server.__exit__)

    def get(self, path: str) -> tuple[int, dict[str, str], bytes]:
        try:
            with urllib.request.urlopen(self.server.http + path) as r:
                return r.status, dict(r.headers), r.read()
        except urllib.error.HTTPError as err:
            with err:
                return err.code, dict(err.headers), err.read()

    def test_health_needs_no_token(self) -> None:
        status, _, body = self.get("/health")
        self.assertEqual((status, json.loads(body)), (200, {"ok": True}))

    def test_file_list_requires_the_token(self) -> None:
        self.assertEqual(self.get("/api/files")[0], 403)
        self.assertEqual(self.get("/api/files?t=wrong")[0], 403)

        status, _, body = self.get(f"/api/files?t={TOKEN}")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {"root": self.root.name, "files": ["main.py"]})

    def test_phone_page_requires_the_token(self) -> None:
        status, _, body = self.get("/?t=wrong")
        self.assertEqual(status, 403)
        self.assertIn(b"Link expired", body)

        status, headers, body = self.get(f"/?t={TOKEN}")
        self.assertEqual(status, 200)
        self.assertIn(b'src="src/app/main.js"', body)
        self.assertEqual(headers["cache-control"], "no-store")

    def test_assets_are_served_with_module_safe_types(self) -> None:
        for path, mime in [("/src/app/main.js", "text/javascript"), ("/src/styles/variables.css", "text/css")]:
            with self.subTest(path=path):
                status, headers, _ = self.get(path)
                self.assertEqual(status, 200)
                self.assertTrue(headers["content-type"].startswith(mime))
                self.assertEqual(headers["cache-control"], "no-cache")

    def test_assets_cant_reach_outside_the_frontend(self) -> None:
        self.assertEqual(self.get("/src/../../desktop-agent/src/main.py")[0], 404)
