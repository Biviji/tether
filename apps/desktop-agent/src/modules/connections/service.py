"""Pairing (how the phone finds this PC) and tracking of connected phones."""
from __future__ import annotations

from urllib.parse import quote

from infrastructure.transport.base import Transport
from modules.connections.models import PairingInfo


def build_pairing(transport: Transport, port: int, token: str) -> PairingInfo:
    host = transport.public_host()
    url = f"{transport.scheme()}://{host}:{port}/?t={quote(token)}"
    return PairingInfo(url=url, host=host, port=port, transport=transport.name)


class ConnectionRegistry:
    """Which phones are connected right now. Used for logging today; for multi-device later."""

    def __init__(self) -> None:
        self._clients: set[str] = set()

    def connected(self, client: str) -> int:
        self._clients.add(client)
        return len(self._clients)

    def disconnected(self, client: str) -> int:
        self._clients.discard(client)
        return len(self._clients)

    @property
    def count(self) -> int:
        return len(self._clients)
