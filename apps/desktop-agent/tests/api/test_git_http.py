"""/api/git over real HTTP: the token, the reply shapes and the { code, message } errors."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

from tests.api.server import LiveServer
from tests.api.test_http import TOKEN, make_export
from tests.helpers import TempProjectCase
from tests.integration.test_git_service import GIT, isolated_env


@unittest.skipUnless(GIT, "git is not installed")
class GitHttpCase(TempProjectCase):
    def setUp(self) -> None:
        super().setUp()
        web = make_export()
        home = Path(tempfile.mkdtemp(prefix="tether-git-"))
        for folder in (web, home):
            self.addCleanup(shutil.rmtree, folder, ignore_errors=True)
        self.env = isolated_env(home)
        patch = mock.patch.dict(os.environ, self.env)         # the agent's git reads its config from here
        patch.start()
        self.addCleanup(patch.stop)
        self.server = LiveServer(self.settings.with_overrides(web_dir=web), TOKEN).__enter__()
        self.addCleanup(self.server.__exit__)

    def call(self, method: str, path: str, body: object = None, token: str = TOKEN) -> tuple[int, dict]:
        joiner = "&" if "?" in path else "?"
        request = urllib.request.Request(
            f"{self.server.http}/api/git/{path}{joiner}t={token}", method=method,
            data=None if body is None else json.dumps(body).encode(), headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=30) as reply:
                return reply.status, json.loads(reply.read())
        except urllib.error.HTTPError as error:
            with error:
                return error.code, json.loads(error.read())

    def git(self, *args: str) -> None:
        subprocess.run(["git", *args], cwd=self.root, env=self.env, check=True, capture_output=True)

    def test_needs_the_token(self) -> None:
        self.assertEqual(self.call("GET", "status", token="wrong"), (403, {"detail": "forbidden"}))

    def test_errors_have_a_code_and_a_message(self) -> None:
        status, body = self.call("GET", "status")
        self.assertEqual((status, body["code"]), (409, "not_a_repo"))
        self.assertTrue(body["message"])
        self.git("init", "-q", "-b", "main")
        self.assertEqual(self.call("GET", "diff?path=../x.py")[0], 400)
        self.assertEqual(self.call("POST", "stage", {"paths": []}), (400, {"code": "invalid", "message": "Bad request"}))
        self.assertEqual(self.call("POST", "commit", {"message": "x"})[1]["code"], "nothing_to_commit")
        self.assertEqual(self.call("POST", "checkout", {"branch": "nope"})[0], 404)
        self.assertEqual(self.call("GET", "log?limit=0")[0], 400)

    def test_stage_commit_log_and_branches(self) -> None:
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.name", "Me")
        self.git("config", "user.email", "me@example.com")
        self.make_file("old.py", "x = 1\n")
        self.git("add", "old.py")
        self.git("commit", "-qm", "Start")
        self.git("mv", "old.py", "new.py")
        self.make_file("added.py", "y\n")

        status, body = self.call("GET", "status")
        self.assertEqual(status, 200)
        self.assertEqual({k: body[k] for k in ("branch", "upstream", "ahead", "behind", "remote", "default")},
                         {"branch": "main", "upstream": None, "ahead": 1, "behind": 0, "remote": None, "default": True})
        self.assertEqual(body["files"], [
            {"path": "added.py", "staged": None, "unstaged": "untracked"},
            {"path": "new.py", "staged": "renamed", "unstaged": None, "from": "old.py"},   # "from" only on a rename
        ])

        diff = self.call("GET", "diff?path=added.py")[1]
        self.assertEqual({k: diff[k] for k in ("path", "staged", "binary", "added", "removed", "truncated")},
                         {"path": "added.py", "staged": False, "binary": False, "added": 1, "removed": 0, "truncated": False})
        self.assertEqual(diff["hunks"][0]["lines"], [{"kind": "+", "old": None, "new": 1, "text": "y"}])

        staged = self.call("POST", "stage", {"paths": ["added.py"]})[1]
        self.assertEqual(staged["files"][0]["staged"], "added")
        status, commit = self.call("POST", "commit", {"message": "Rename and add"})
        self.assertEqual((status, commit["subject"], commit["mine"], commit["pushed"]), (200, "Rename and add", True, False))
        self.assertEqual([c["subject"] for c in self.call("GET", "log?limit=5")[1]["commits"]], ["Rename and add", "Start"])

        self.assertEqual(self.call("POST", "checkout", {"branch": "dev", "create": True})[1]["branch"], "dev")
        branches = self.call("GET", "branches")[1]
        self.assertEqual((branches["current"], [b["name"] for b in branches["branches"]]), ("dev", ["dev", "main"]))
        self.assertEqual(self.call("POST", "push")[1]["code"], "no_remote")


if __name__ == "__main__":
    unittest.main()
