from __future__ import annotations

import io
import unittest

from main import print_qr


class PrintQrTest(unittest.TestCase):
    def test_draws_the_code_on_a_utf8_console(self) -> None:
        out = io.StringIO()
        print_qr("http://192.168.0.2:8765/?t=abc", out)
        self.assertIn("█", out.getvalue())

    def test_a_console_that_cannot_draw_it_does_not_stop_the_agent(self) -> None:
        raw = io.BytesIO()
        out = io.TextIOWrapper(raw, encoding="cp1252")
        print_qr("http://192.168.0.2:8765/?t=abc", out)
        out.flush()
        self.assertIn(b"can't draw the QR code", raw.getvalue())
