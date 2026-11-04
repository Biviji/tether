"""
Remote IDE - desktop agent (v0.1)

Runs on your PC. Serves a phone code editor over your local Wi-Fi and writes every
edit straight into your project folder, so it shows up live in PyCharm (or any IDE
that reloads files from disk). Edits made on the PC are pushed back to the phone.

Usage:
    python agent.py /path/to/your/project
    python agent.py .                      # current folder
    python agent.py . --new-token          # invalidate old phone links
"""
from __future__ import annotations

import argparse
import hashlib
import json
import logging
import mimetypes
import os
import secrets
import socket
import sys
import time
from pathlib import Path

import asyncio
import uvicorn
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

IGNORED_DIRS = {
    ".git", ".idea", ".vscode", ".venv", "venv", "env", "__pycache__", "node_modules",
    ".mypy_cache", ".pytest_cache", ".gradle", "build", "dist", "target", "out",
}
MAX_FILE_BYTES = 1_000_000      # don't stream huge/binary-ish files to a phone
MAX_LISTED_FILES = 5000
POLL_SECONDS = 0.5              # how often we check the open file for PC-side edits

HERE = Path(__file__).resolve().parent
PHONE_DIR = HERE.parent / "mobile-web"
PHONE_PAGE = PHONE_DIR / "index.html"
PHONE_ASSET_DIRS = ("css", "js")   # served as-is; they hold no secrets, so no token needed

# Windows can map .js to text/plain via the registry, and browsers refuse to run
# ES modules served that way.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")
TOKEN_FILE = Path.home() / ".remote-ide" / "token"

log = logging.getLogger("agent")


def digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# --------------------------------------------------------------------------- workspace
class Workspace:
    """All file access goes through here, so nothing can escape the project folder."""

    def __init__(self, root: Path):
        self.root = root.resolve()
        self.known: dict[str, str] = {}   # rel path -> hash of the content the phone has
        self.crlf: dict[str, bool] = {}   # remember Windows line endings per file

    def resolve(self, rel: str) -> Path:
        if not isinstance(rel, str) or not rel.strip() or "\x00" in rel:
            raise ValueError("Invalid path")
        path = (self.root / rel).resolve()
        if path == self.root or self.root not in path.parents:
            raise ValueError("Path is outside the project")
        if any(part in IGNORED_DIRS for part in path.relative_to(self.root).parts):
            raise ValueError("That folder is excluded")
        return path

    def rel(self, path: Path) -> str:
        return path.relative_to(self.root).as_posix()

    def list_files(self) -> list[str]:
        files: list[str] = []
        for dirpath, dirnames, filenames in os.walk(self.root):
            dirnames[:] = sorted(d for d in dirnames if d not in IGNORED_DIRS and not d.startswith("."))
            for name in sorted(filenames):
                full = Path(dirpath) / name
                try:
                    if full.stat().st_size > MAX_FILE_BYTES:
                        continue
                except OSError:
                    continue
                files.append(self.rel(full))
                if len(files) >= MAX_LISTED_FILES:
                    return files
        return files

    def read(self, rel: str) -> tuple[str, int]:
        path = self.resolve(rel)
        stat = path.stat()
        if stat.st_size > MAX_FILE_BYTES:
            raise ValueError("File is too large to edit on the phone")
        raw = path.read_bytes()
        if b"\x00" in raw:
            raise ValueError("Binary file - can't edit here")
        text = raw.decode("utf-8")                     # UnicodeDecodeError -> caller reports it
        self.crlf[rel] = "\r\n" in text
        return text.replace("\r\n", "\n"), stat.st_mtime_ns

    def write(self, rel: str, text: str) -> int:
        path = self.resolve(rel)
        if len(text.encode("utf-8")) > MAX_FILE_BYTES:
            raise ValueError("File is too large")
        path.parent.mkdir(parents=True, exist_ok=True)
        on_disk = text.replace("\n", "\r\n") if self.crlf.get(rel) else text
        # Written in place (not temp+rename): PyCharm handles it well and it never
        # trips over Windows file locks. Files are small, so a torn read is unlikely
        # and the next poll/write corrects it anyway.
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(on_disk)
        self.known[rel] = digest(text)
        return path.stat().st_mtime_ns

    def create_if_missing(self, rel: str) -> None:
        path = self.resolve(rel)
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.touch()
            log.info("created %s", rel)

    def rename(self, src_rel: str, dst_rel: str) -> str:
        """Rename/move a file inside the project. Returns the new relative path."""
        src = self.resolve(src_rel)
        dst = self.resolve(dst_rel)
        if not src.is_file():
            raise FileNotFoundError(src_rel)
        # resolve() returns the on-disk spelling on Windows, which would turn a
        # case-only rename (foo.py -> Foo.py) into a no-op. Keep the requested name.
        dst = dst.with_name(Path(dst_rel).name)
        if self.rel(src) == self.rel(dst):
            raise ValueError("That's already the file's name")
        if dst.exists() and not os.path.samefile(src, dst):
            raise ValueError("A file with that name already exists")
        dst.parent.mkdir(parents=True, exist_ok=True)
        src.rename(dst)

        old, new = self.rel(src), self.rel(dst)
        for table in (self.known, self.crlf):
            if old in table:
                table[new] = table.pop(old)
        log.info("renamed %s -> %s", old, new)
        return new


# --------------------------------------------------------------------------- app
def build_app(ws_root: Workspace, token: str) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    def token_ok(candidate: str | None) -> bool:
        return bool(candidate) and secrets.compare_digest(candidate, token)

    for folder in PHONE_ASSET_DIRS:
        app.mount(f"/{folder}", StaticFiles(directory=PHONE_DIR / folder), name=folder)

    @app.middleware("http")
    async def revalidate_assets(request, call_next):
        """Make the phone re-check CSS/JS on every load, so edits show up without a stale cache."""
        response = await call_next(request)
        if request.url.path.startswith(tuple(f"/{d}/" for d in PHONE_ASSET_DIRS)):
            response.headers["Cache-Control"] = "no-cache"
        return response

    @app.get("/health")
    def health():
        return {"ok": True}

    @app.get("/", response_class=HTMLResponse)
    def phone_page(t: str = ""):
        if not token_ok(t):
            return HTMLResponse("<h3>Link expired. Scan the QR code shown on your PC again.</h3>", status_code=403)
        return HTMLResponse(PHONE_PAGE.read_text(encoding="utf-8"), headers={"Cache-Control": "no-store"})

    @app.get("/api/files")
    def files(t: str = ""):
        if not token_ok(t):
            return JSONResponse({"error": "forbidden"}, status_code=403)
        return {"root": ws_root.root.name, "files": ws_root.list_files()}

    @app.websocket("/ws")
    async def socket_endpoint(ws: WebSocket, t: str = ""):
        if not token_ok(t):
            await ws.close(code=1008)
            return
        await ws.accept()
        client = f"{ws.client.host}:{ws.client.port}" if ws.client else "phone"
        log.info("phone connected (%s)", client)

        state = {"path": None, "mtime": None}
        last_seq: dict[str, int] = {}

        async def send(msg: dict):
            await ws.send_text(json.dumps(msg))

        async def watch_open_file():
            """Push edits made on the PC (e.g. in PyCharm) back to the phone."""
            while True:
                await asyncio.sleep(POLL_SECONDS)
                rel = state["path"]
                if not rel:
                    continue
                try:
                    mtime = ws_root.resolve(rel).stat().st_mtime_ns
                    if mtime == state["mtime"]:
                        continue
                    state["mtime"] = mtime
                    text, _ = ws_root.read(rel)
                except (OSError, ValueError, UnicodeDecodeError):
                    continue
                if digest(text) != ws_root.known.get(rel):
                    ws_root.known[rel] = digest(text)
                    log.info("PC-side change -> phone: %s", rel)
                    await send({"type": "external", "path": rel, "content": text})

        watcher = asyncio.create_task(watch_open_file())
        try:
            while True:
                raw = await ws.receive_text()
                try:
                    msg = json.loads(raw)
                    kind = msg.get("type")
                except (ValueError, AttributeError):
                    await send({"type": "error", "message": "Malformed message"})
                    continue

                try:
                    if kind == "open":
                        rel = msg.get("path")
                        if msg.get("create"):
                            ws_root.create_if_missing(rel)
                        text, mtime = ws_root.read(rel)
                        ws_root.known[rel] = digest(text)
                        state.update(path=rel, mtime=mtime)
                        log.info("open %s", rel)
                        await send({"type": "opened", "path": rel, "content": text})

                    elif kind == "close":
                        state.update(path=None, mtime=None)

                    elif kind == "write":
                        rel, content, seq = msg.get("path"), msg.get("content"), msg.get("seq")
                        if not isinstance(content, str) or not isinstance(seq, int):
                            raise ValueError("Bad write message")
                        if seq <= last_seq.get(rel, 0):
                            continue                      # stale / out-of-order: newer text already on disk
                        started = time.perf_counter()
                        mtime = ws_root.write(rel, content)
                        last_seq[rel] = seq
                        if rel == state["path"]:
                            state["mtime"] = mtime          # our own write is not a "PC-side change"
                        log.info("write %s (%d chars, %.1f ms)", rel, len(content), (time.perf_counter() - started) * 1000)
                        await send({"type": "ack", "path": rel, "seq": seq})

                    elif kind == "rename":
                        old = msg.get("path")
                        new = ws_root.rename(old, msg.get("to"))
                        if old in last_seq:
                            last_seq[new] = last_seq.pop(old)   # the phone keeps counting seq for the new name
                        if state["path"] == old:
                            state.update(path=new, mtime=ws_root.resolve(new).stat().st_mtime_ns)
                        await send({"type": "renamed", "from": old, "to": new})

                    elif kind == "ping":
                        await send({"type": "pong"})

                    else:
                        await send({"type": "error", "message": f"Unknown message type: {kind}"})

                # `op` lets the phone tell which request failed (e.g. to cancel a pending rename).
                except FileNotFoundError:
                    await send({"type": "error", "op": kind, "message": "File not found"})
                except UnicodeDecodeError:
                    await send({"type": "error", "op": kind, "message": "Not a UTF-8 text file"})
                except (ValueError, OSError) as exc:
                    log.warning("%s failed: %s", kind, exc)
                    await send({"type": "error", "op": kind, "message": str(exc)})
        except WebSocketDisconnect:
            pass
        finally:
            watcher.cancel()
            log.info("phone disconnected (%s)", client)

    return app


# --------------------------------------------------------------------------- startup
def lan_ip() -> str:
    """The address other devices on your Wi-Fi use to reach this PC."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))   # no packet is sent; this just picks the right interface
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def load_token(rotate: bool) -> str:
    if not rotate and TOKEN_FILE.exists():
        existing = TOKEN_FILE.read_text().strip()
        if existing:
            return existing
    TOKEN_FILE.parent.mkdir(parents=True, exist_ok=True)
    token = secrets.token_urlsafe(18)
    TOKEN_FILE.write_text(token)
    try:
        os.chmod(TOKEN_FILE, 0o600)
    except OSError:
        pass
    return token


def print_qr(url: str) -> None:
    try:
        import qrcode
    except ImportError:
        print("  (pip install qrcode to get a scannable QR code here)")
        return
    qr = qrcode.QRCode(border=1)
    qr.add_data(url)
    qr.print_ascii(invert=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Edit your project from your phone.")
    parser.add_argument("project", help="Project folder to expose (e.g. your PyCharm project)")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--host", default="0.0.0.0", help="Interface to listen on (default: all)")
    parser.add_argument("--new-token", action="store_true", help="Generate a new secret link")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s  %(message)s", datefmt="%H:%M:%S")

    root = Path(args.project).expanduser()
    if not root.is_dir():
        sys.exit(f"Not a folder: {root}")
    if not PHONE_PAGE.exists():
        sys.exit(f"Phone page missing: {PHONE_PAGE}")

    token = load_token(args.new_token)
    url = f"http://{lan_ip()}:{args.port}/?t={token}"

    print(f"\n  Project : {root.resolve()}")
    print(f"  Open on your phone (same Wi-Fi):\n  {url}\n")
    print_qr(url)
    print("\n  Ctrl+C to stop.\n")

    uvicorn.run(build_app(Workspace(root), token), host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
