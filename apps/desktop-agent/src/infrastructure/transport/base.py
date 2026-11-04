"""
How the phone reaches this PC. Today that's the local network (lan.py); a relay
or Tailscale transport (roadmap v0.5) implements the same interface.
"""
from __future__ import annotations

from typing import Protocol


class Transport(Protocol):
    name: str

    def public_host(self) -> str:
        """Host name or IP the phone should connect to."""
        ...

    def scheme(self) -> str:
        """"http" or "https"."""
        ...
