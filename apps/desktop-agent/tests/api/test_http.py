from __future__ import annotations

import json
import shutil
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

from tests.api.server import LiveServer
from tests.helpers import TempProjectCase

TOKEN = "test-token"
PAGE = b"<!doctype html><title>Tether</title><div id=app-marker></div>"


def make_export() -> Path:
    """A tiny stand-in for apps/web/out, so these tests don't need a Node build."""
    out = Path(tempfile.mkdtemp(prefix="tether-web-"))
    files = {
        "index.html": PAGE,
        "404.html": b"<h1>404</h1>",
        "_next/static/chunks/app-1a2b.js": b"console.log('app')",
        "_next/static/css/app-3c4d.css": b"body{}",
        "_next/static/media/plex.woff2": b"wOF2",
        "brand/wordmark.png": b"\x89PNG",
    }
    for rel, data in files.items():
        (out / rel).parent.mkdir(parents=True, exist_ok=True)
        (out / rel).write_bytes(data)
    return out


class HttpCase(TempProjectCase):
    legacy = False

    def setUp(self) -> None:
        super().setUp()
        self.make_file("main.py", b"print(1)")
        if self.legacy:
            self.settings = self.settings.with_overrides(web_ui="legacy")
        else:
            web = make_export()
            self.addCleanup(shutil.rmtree, web, ignore_errors=True)
            self.settings = self.settings.with_overrides(web_ui="app", web_dir=web)
        self.server = LiveServer(self.settings, TOKEN).__enter__()
        self.addCleanup(self.server.__exit__)

    def get(self, path: str) -> tuple[int, dict[str, str], bytes]:
        try:
            with urllib.request.urlopen(self.server.http + path) as r:
                return r.status, {k.lower(): v for k, v in r.headers.items()}, r.read()
        except urllib.error.HTTPError as err:
            with err:
                return err.code, {k.lower(): v for k, v in err.headers.items()}, err.read()


class ApiTest(HttpCase):
    def test_health_needs_no_token(self) -> None:
        status, _, body = self.get("/health")
        self.assertEqual((status, json.loads(body)), (200, {"ok": True}))

    def test_file_list_requires_the_token(self) -> None:
        self.assertEqual(self.get("/api/files")[0], 403)
        self.assertEqual(self.get("/api/files?t=wrong")[0], 403)

        status, _, body = self.get(f"/api/files?t={TOKEN}")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {"root": self.root.name, "files": ["main.py"]})

    def test_api_responses_keep_their_own_caching(self) -> None:
        _, headers, _ = self.get(f"/api/files?t={TOKEN}")
        self.assertNotIn("cache-control", headers)


class ExportWebTest(HttpCase):
    def test_phone_page_requires_the_token(self) -> None:
        status, _, body = self.get("/?t=wrong")
        self.assertEqual(status, 403)
        self.assertIn(b"Link expired", body)

        status, headers, body = self.get(f"/?t={TOKEN}")
        self.assertEqual((status, body), (200, PAGE))
        self.assertEqual(headers["cache-control"], "no-store")

    def test_the_page_file_itself_is_also_gated(self) -> None:
        self.assertEqual(self.get("/index.html")[0], 403)
        self.assertEqual(self.get(f"/index.html?t={TOKEN}")[0], 200)

    def test_assets_need_no_token_and_hashed_ones_are_cached_forever(self) -> None:
        cases = [
            ("/_next/static/chunks/app-1a2b.js", "text/javascript", "public, max-age=31536000, immutable"),
            ("/_next/static/css/app-3c4d.css", "text/css", "public, max-age=31536000, immutable"),
            ("/_next/static/media/plex.woff2", "font/woff2", "public, max-age=31536000, immutable"),
            ("/brand/wordmark.png", "image/png", "no-cache"),
        ]
        for path, mime, cache in cases:
            with self.subTest(path=path):
                status, headers, _ = self.get(path)
                self.assertEqual(status, 200)
                self.assertTrue(headers["content-type"].startswith(mime), headers["content-type"])
                self.assertEqual(headers["cache-control"], cache)

    def test_unknown_pages_fall_back_to_the_app_with_the_token(self) -> None:
        self.assertEqual(self.get(f"/files/?t={TOKEN}")[2], PAGE)
        self.assertEqual(self.get("/files/")[0], 403)

    def test_a_missing_asset_is_a_404_not_the_page(self) -> None:
        status, _, body = self.get(f"/_next/static/chunks/gone.js?t={TOKEN}")
        self.assertEqual(status, 404)
        self.assertNotEqual(body, PAGE)

    def test_assets_cant_reach_outside_the_build(self) -> None:
        self.assertIn(self.get("/../desktop-agent/src/main.py")[0], {403, 404})
        self.assertIn(self.get("/_next/../../main.py")[0], {403, 404})

    def test_api_and_socket_paths_win_over_the_files(self) -> None:
        self.assertEqual(self.get("/health")[0], 200)
        self.assertEqual(self.get("/api/files")[0], 403)     # the API's own guard, not the page


class LegacyWebTest(HttpCase):
    legacy = True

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
