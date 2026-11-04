"""
Access control: one secret token per PC, embedded in the phone link.
The token is kept in a file so the link survives restarts; rotating it
invalidates every link handed out before.
"""
from __future__ import annotations

import os
from pathlib import Path

from core.security import generate_token, tokens_match


def load_or_create_token(token_file: Path, *, rotate: bool = False) -> str:
    if not rotate and token_file.exists():
        existing = token_file.read_text().strip()
        if existing:
            return existing
    token_file.parent.mkdir(parents=True, exist_ok=True)
    token = generate_token()
    token_file.write_text(token)
    try:
        os.chmod(token_file, 0o600)      # owner-only; a no-op on most Windows setups
    except OSError:
        pass
    return token


class AuthService:
    def __init__(self, token: str):
        self._token = token

    @property
    def token(self) -> str:
        return self._token

    def is_authorized(self, candidate: str | None) -> bool:
        return tokens_match(candidate, self._token)
