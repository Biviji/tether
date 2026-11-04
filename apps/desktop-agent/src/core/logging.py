"""Logging setup. Modules get their logger with get_logger(__name__)."""
from __future__ import annotations

import logging

ROOT_LOGGER = "tether"


def setup_logging(level: int = logging.INFO) -> None:
    logging.basicConfig(level=level, format="%(asctime)s  %(message)s", datefmt="%H:%M:%S")


def get_logger(name: str) -> logging.Logger:
    """All loggers live under "tether" so they can be filtered or silenced together."""
    return logging.getLogger(f"{ROOT_LOGGER}.{name}")
