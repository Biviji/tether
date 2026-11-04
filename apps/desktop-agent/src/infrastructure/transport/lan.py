"""Direct connection over the local Wi-Fi network."""
from __future__ import annotations

import socket


class LanTransport:
    name = "lan"

    def public_host(self) -> str:
        """The address other devices on your Wi-Fi use to reach this PC."""
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.connect(("10.255.255.255", 1))   # no packet is sent; this just picks the right interface
            return s.getsockname()[0]
        except OSError:
            return "127.0.0.1"
        finally:
            s.close()

    def scheme(self) -> str:
        return "http"
