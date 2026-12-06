from __future__ import annotations

import re
from unittest import mock

from api.routers.web import frontend_missing
from config import AGENT_DIR, AGENT_VERSION, DEFAULT_WEB_DIR, Settings
from modules.auth.service import AuthService, load_or_create_token
from modules.connections.service import ConnectionRegistry, build_pairing
from tests.helpers import TempProjectCase


class SettingsTest(TempProjectCase):
    def test_env_overrides_defaults_and_cli_overrides_env(self) -> None:
        env = {"TETHER_PORT": "9000", "TETHER_HOST": "127.0.0.1", "TETHER_TOKEN_FILE": str(self.root / "tok")}
        settings = Settings.from_env(self.root, env)
        self.assertEqual((settings.port, settings.host), (9000, "127.0.0.1"))
        self.assertEqual(settings.token_file, self.root / "tok")

        settings = settings.with_overrides(port=9100, host=None)   # None = flag not given
        self.assertEqual((settings.port, settings.host), (9100, "127.0.0.1"))

    def test_serves_the_app_build_unless_told_otherwise(self) -> None:
        self.assertEqual(Settings.from_env(self.root, {}).web_root, DEFAULT_WEB_DIR)
        explicit = Settings.from_env(self.root, {"TETHER_WEB_DIR": str(self.root)})
        self.assertEqual(explicit.web_root, self.root)

    def test_missing_build_explains_how_to_make_it(self) -> None:
        settings = Settings(project_root=self.root)
        with mock.patch("config.DEFAULT_WEB_DIR", self.root / "not-built"):
            self.assertIn("npm run build", frontend_missing(settings))
        self.make_file("web/index.html", "<html>")
        self.assertIsNone(frontend_missing(settings.with_overrides(web_dir=self.root / "web")))

    def test_agent_version_matches_pyproject(self) -> None:
        pyproject = (AGENT_DIR / "pyproject.toml").read_text(encoding="utf-8")
        self.assertEqual(re.search(r'^version = "([^"]+)"', pyproject, re.M).group(1), AGENT_VERSION)

    def test_practice_mode(self) -> None:
        settings = Settings.from_env(self.root, {})
        self.assertEqual((settings.practice, settings.timeout), (False, 1800.0))
        settings = Settings.from_env(self.root, {"TETHER_PRACTICE": "1"})
        self.assertEqual((settings.practice, settings.timeout), (True, 10.0))
        self.assertFalse(Settings.from_env(self.root, {"TETHER_PRACTICE": "0"}).practice)
        self.assertTrue(Settings.from_env(self.root, {}).with_overrides(practice=True).practice)
        self.assertEqual(Settings(project_root=self.root, practice=True, run_timeout=5.0).timeout, 5.0)

    def test_defaults_without_env(self) -> None:
        settings = Settings.from_env(self.root, {})
        self.assertEqual(settings.port, 8765)
        self.assertEqual(settings.project_root, self.root)


class AuthTest(TempProjectCase):
    def test_token_is_persisted_and_can_be_rotated(self) -> None:
        token_file = self.root / "secret" / "token"
        first = load_or_create_token(token_file)
        self.assertEqual(load_or_create_token(token_file), first)
        rotated = load_or_create_token(token_file, rotate=True)
        self.assertNotEqual(rotated, first)
        self.assertEqual(token_file.read_text(), rotated)

    def test_authorization(self) -> None:
        auth = AuthService("secret")
        self.assertTrue(auth.is_authorized("secret"))
        for wrong in ("", None, "Secret", "secret "):
            with self.subTest(wrong=wrong):
                self.assertFalse(auth.is_authorized(wrong))


class FakeTransport:
    name = "fake"

    def public_host(self) -> str:
        return "10.0.0.7"

    def scheme(self) -> str:
        return "http"


class ConnectionsTest(TempProjectCase):
    def test_pairing_url(self) -> None:
        pairing = build_pairing(FakeTransport(), 8765, "tok_-1")
        self.assertEqual(pairing.url, "http://10.0.0.7:8765/?t=tok_-1")
        self.assertEqual(pairing.transport, "fake")

    def test_registry_counts_clients(self) -> None:
        registry = ConnectionRegistry()
        self.assertEqual(registry.connected("a"), 1)
        self.assertEqual(registry.connected("b"), 2)
        self.assertEqual(registry.disconnected("a"), 1)
        self.assertEqual(registry.disconnected("missing"), 1)
