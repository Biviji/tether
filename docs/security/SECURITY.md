# Security model (v0.1)

## What's protected and how

| Threat | Protection | Where |
|---|---|---|
| Someone else on the Wi-Fi opens the editor | Every request needs the secret token from the pairing link (~144 random bits), compared in constant time | `modules/auth/`, `core/security.py`, `api/dependencies.py` |
| An old link keeps working | `--new-token` rotates the token; the old one stops working immediately | `modules/auth/service.py` |
| A phone reads or writes outside the project | Every path is resolved (symlinks included) and must stay inside the project root | `infrastructure/filesystem/path_validator.py` |
| A phone edits `.git`, `.venv`, `node_modules`... | Excluded folders are refused for every operation and hidden from the list | `config.py` (`ignored_dirs`), `path_validator.py` |
| Huge or binary files crash the phone | Files over 1 MB, with NUL bytes or not UTF-8 are refused | `modules/files/service.py` |
| Malformed messages break the agent | Every message is schema-validated; bad ones get an `error` reply and the connection stays up | `api/schemas/sync.py`, `api/routers/sync.py` |

The token lives in `~/.remote-ide/token` (owner-only permissions where the OS supports it).
On the phone, the new app keeps the token in the page address (`?t=`) and in the
browser's local storage. It stays in the address on purpose: "Add to Home Screen" saves
the address that is showing, and an iPhone home-screen app can't read Safari's storage.
Rotating the token (`--new-token`) invalidates every saved link and icon.
The page's scripts and styles are served without the token; they contain no secrets. The new
app's page (`--web-ui app`) is served without it too, so it can tell you when the link is
missing or expired; every API call and the WebSocket still need the token. Anyone on the
network can therefore see that a Tether agent runs on that port, but not your files.

## Known limits

- **Plain HTTP.** Traffic on the local network is not encrypted, and the token is in
  the URL. Don't run the agent on networks you don't trust. v0.5 (Tailscale / relay)
  fixes this with an encrypted transport.
- **One token for everything.** Anyone with the link has full read/write access to the
  project. There are no per-device tokens or permissions yet.
- **No rate limiting** on token guesses. The token's length makes guessing impractical,
  but a lockout would be good defence in depth.

## Reporting a problem

Open a private security advisory on the repository rather than a public issue.
