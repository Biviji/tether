# Tether

Edit the code on your PC from your phone: type on the phone and it appears live in the file open
in PyCharm; edits you make in PyCharm flow back to the phone. When both sides change the file at
once, the agent merges the edits instead of letting one overwrite the other.

```
phone (Safari)  ──Wi-Fi / WebSocket──▶  desktop agent (Python)  ──writes──▶  project folder  ◀── PyCharm reloads it
```

There is no PyCharm plugin and no App Store app. PyCharm already watches your project folder and
reloads files that change on disk, so the agent edits those files directly; the phone app is a web
app the agent serves, which you add to your home screen.

## Run it

Needs Python 3.10+ and Node.js 24+ (the phone app is built once on your PC).

```powershell
git clone https://github.com/Biviji/tether.git    # once per computer
cd tether
.\scripts\dev.ps1 -Project "C:\path\to\project"  # start the agent
./scripts/dev.sh ~/path/to/project                 # the same on macOS and Linux
```

`dev.ps1` updates itself from GitHub on every start (and runs first-time setup if needed),
so every computer gets new features without reinstalling. It only fast-forwards `main` with
no local changes; otherwise, or when offline, it warns and starts the version you have.
Skip the check with `-NoUpdate`, or update without starting with `.\scripts\update.ps1`.

1. The terminal prints a link and a QR code. Scan it with your iPhone camera (phone and PC on the same Wi-Fi).
2. Install it: in Safari tap **Share → Add to Home Screen → Add**. The app shows these steps the first
   time. From then on it opens from its icon, full screen and without the address bar.
3. Open the same file in PyCharm and on the phone, then type on the phone.

## On the phone
- **Editor:** syntax highlighting for Python, JavaScript, TypeScript, Java, Go, JSON and Markdown,
  with Tether's own keyboard (code keys, letters, suggestions from the file) instead of the phone's.
  Enter keeps the indent, Tab and backspace work by indent level, brackets and quotes close themselves.
- **Files:** the project tree with create (pick the file type), new folder, rename, copy path and delete;
  "show open file" and collapse / expand all.
- **Tabs and drawer:** open files stay as tabs; the tree slides over the editor without leaving it.
- **Search:** find files by name. Searching inside files comes later.
- **Sync:** every edit reaches the PC as you type. Edits on both sides are merged line by line; lines
  changed on both sides are kept from both, between conflict markers.

The installed app needs the PC to be reachable when it opens. Opening it offline (with the Offline
screen instead of a Safari error) needs HTTPS, which comes with remote access in v0.5.

More options, tests and conventions: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## If it doesn't connect
- **Windows Firewall:** the first run shows a prompt. Allow Python on *Private* networks.
- **Campus/hotel Wi-Fi** often blocks device-to-device traffic. Use your phone's hotspot for the PC, or move on to v0.5 (Tailscale).
- **PyCharm shows the change late:** Settings → Appearance & Behavior → System Settings → enable
  "Synchronize external changes when switching to the IDE window or opening an editor tab".
  PyCharm also refreshes on its own within about a second while the file has no unsaved edits in PyCharm.

## Security
The link contains a random secret; without it the agent refuses every request. Only files inside the
project are reachable, and `.git`, `.venv`, `node_modules` and similar are excluded. Traffic is plain HTTP
on your local network, so don't run it on networks you don't trust. Details: [docs/security/SECURITY.md](docs/security/SECURITY.md).

## Repository layout
```
tether/
├── apps/
│   ├── desktop-agent/          # Python / FastAPI server on your PC
│   │   ├── src/
│   │   │   ├── main.py         #   entry point + composition root
│   │   │   ├── config.py       #   settings (defaults → env → CLI)
│   │   │   ├── api/            #   HTTP / WebSocket layer: routers, schemas, dependencies
│   │   │   ├── modules/        #   business logic: files, sync, auth, connections
│   │   │   ├── infrastructure/ #   adapters: filesystem, watcher, transport
│   │   │   └── core/           #   errors, security, logging
│   │   ├── tests/              #   unit / integration / api
│   │   ├── pyproject.toml
│   │   └── requirements.txt
│   └── web/                    # phone app: Next.js + TypeScript, a static export the agent serves
│       ├── src/
│       │   ├── app/            #   the page, app shell and cross-feature flows
│       │   ├── features/       #   connection, explorer, editor (keyboard, suggestions), search, install
│       │   ├── components/     #   shared UI from the design boards
│       │   ├── core/           #   socket, api, token, stores, paths, file search
│       │   └── design/         #   tokens.css, icons, fonts
│       └── tests/              #   Vitest + React Testing Library
├── packages/protocol/          # the phone ↔ agent contract: PROTOCOL.md, events.schema.json, openapi.yaml
├── docs/                       # architecture, ADRs, API, security, development
├── scripts/                    # setup, dev and update (.ps1 for Windows, .sh for macOS and Linux)
└── .github/workflows/          # agent tests and phone app checks
```

How the layers depend on each other, and where upcoming features (git, terminal,
relay) will go: [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md).

## Roadmap
| Version | Feature |
|---|---|
| v0.1 ✓ | Phone → file in PyCharm, plus PC → phone updates for the open file; create, rename and delete files |
| v0.2 (in progress) | The new phone app: real editor, tabs, drawer, search, install to the home screen; two-way merge when both sides edit at once |
| v0.3 | Git status, diff, commit and push buttons |
| v0.4 | Run the file and tests, stream output to the phone |
| v0.5 | Reach the PC from anywhere (Tailscale) |
| v0.6 | PyCharm plugin in Kotlin: show the phone's cursor, open files automatically |
| v1.0 | Cloud mode while the PC is off |
