from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class PairingInfo:
    """What the phone needs to connect: shown on the PC as a link and QR code."""
    url: str
    host: str
    port: int
    transport: str
