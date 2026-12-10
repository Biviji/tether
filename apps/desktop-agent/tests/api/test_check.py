from __future__ import annotations

import json
import shutil
import unittest
import urllib.error
import urllib.request

from tests.api.test_http import TOKEN, HttpCase


class CheckApiTest(HttpCase):
    def post(self, path: str, body: object) -> tuple[int, dict]:
        request = urllib.request.Request(self.server.http + path, data=json.dumps(body).encode(),
                                         headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(request) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as err:
            with err:
                return err.code, json.loads(err.read() or b"{}")

    def test_needs_the_token(self) -> None:
        self.assertEqual(self.post("/api/check", {"path": "a.cpp", "text": ""})[0], 403)

    def test_other_languages_are_unsupported(self) -> None:
        status, body = self.post(f"/api/check?t={TOKEN}", {"path": "main.py", "text": "print(1)"})
        self.assertEqual((status, body["code"]), (422, "unsupported"))

    def test_bad_requests(self) -> None:
        self.assertEqual(self.post(f"/api/check?t={TOKEN}", {"text": ""})[0], 400)
        self.assertEqual(self.post(f"/api/check?t={TOKEN}", {"path": "../x.cpp", "text": ""})[0], 400)

    @unittest.skipUnless(shutil.which("g++"), "needs g++")
    def test_checks_cpp(self) -> None:
        status, body = self.post(f"/api/check?t={TOKEN}", {"path": "a.cpp", "text": "int main() { return x; }\n"})
        self.assertEqual((status, body["checker"]), (200, "g++"))
        (first,) = body["diagnostics"][:1]
        self.assertEqual((first["line"], first["severity"]), (1, "error"))
        self.assertIn("x", first["message"])
