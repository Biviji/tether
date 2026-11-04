"""
Test suite. Run from apps/desktop-agent:

    python -m unittest discover -s tests -t .      # standard library, no extra installs
    pytest                                          # also works if pytest is installed

unit/         one class at a time, real temp folders, no server
integration/  modules working together (sync session + file service + disk)
api/          the real app over HTTP and WebSocket
"""
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))
