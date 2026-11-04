"""Small security primitives. Kept here so every module uses the same, safe implementation."""
from __future__ import annotations

import hashlib
import secrets

TOKEN_BYTES = 18   # ~144 bits of randomness, 24 URL-safe characters


def generate_token() -> str:
    return secrets.token_urlsafe(TOKEN_BYTES)


def tokens_match(candidate: str | None, expected: str) -> bool:
    """Constant-time comparison, so response timing doesn't leak the token."""
    return bool(candidate) and secrets.compare_digest(candidate, expected)


def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()
