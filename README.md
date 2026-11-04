# Remote IDE (v0.1)

Type code on your phone and it appears live in the file open in PyCharm on your PC.
Edits you make in PyCharm flow back to the phone.

```
phone (Safari)  ──Wi-Fi / WebSocket──▶  desktop agent (Python)  ──writes──▶  project folder  ◀── PyCharm reloads it
```

v0.1 needs no PyCharm plugin. PyCharm already watches your project folder and reloads
files that change on disk; the agent edits those files directly.

## Run it

```bash
cd apps/desktop-agent
python -m venv .venv
.venv\Scripts\activate          # Windows  (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
python agent.py "C:\path\to\your\pycharm\project"
```

1. The terminal prints a link and a QR code. Scan it with your iPhone camera (phone and PC on the same Wi-Fi).
2. In Safari: Share → Add to Home Screen, so it opens like an app.
3. Open the same file in PyCharm and on the phone, then type on the phone.

## If it doesn't connect
- **Windows Firewall:** the first run shows a prompt. Allow Python on *Private* networks.
- **Campus/hotel Wi-Fi** often blocks device-to-device traffic. Use your phone's hotspot for the PC, or move on to v0.5 (Tailscale).
- **PyCharm shows the change late:** Settings → Appearance & Behavior → System Settings → enable
  "Synchronize external changes when switching to the IDE window or opening an editor tab".
  PyCharm also refreshes on its own within about a second while the file has no unsaved edits in PyCharm.

## Security (v0.1)
- The link contains a random secret. Without it the agent refuses every request.
  Run with `--new-token` to invalidate old links.
- Only files inside the project folder are reachable; `.git`, `.venv`, `node_modules` and similar are excluded.
- Traffic is plain HTTP on your local network. Don't run it on networks you don't trust (v0.5 fixes this with Tailscale).

## Layout
```
remote-ide/
├── apps/
│   ├── mobile-web/               # phone editor (served by the agent)
│   │   ├── index.html            #   markup only
│   │   ├── css/
│   │   │   ├── tokens.css        #   design variables: colors, fonts, spacing, light/dark
│   │   │   ├── base.css          #   reset + plain element styles
│   │   │   ├── layout.css        #   app shell and views
│   │   │   └── components.css    #   header, file list, editor, keybar, toast (BEM)
│   │   └── js/                   #   ES modules
│   │       ├── main.js           #   entry point: wires modules, routes messages, actions
│   │       ├── socket.js         #   WebSocket + auto-reconnect
│   │       ├── sync.js           #   seq/ack bookkeeping, debounced writes
│   │       ├── editor.js         #   textarea: smart Enter, Tab, keybar, cursor position
│   │       ├── files.js          #   file list: load, filter, render
│   │       ├── dialog.js         #   New file / Rename path dialog
│   │       ├── api.js            #   HTTP calls
│   │       └── ui.js             #   toast, view switching, small DOM helpers
│   └── desktop-agent/agent.py    # FastAPI + WebSocket server on your PC
└── packages/protocol/PROTOCOL.md # message format between phone and agent
```

## Roadmap
| Version | Feature |
|---|---|
| v0.1 ✓ | Phone → file in PyCharm, plus PC → phone updates for the open file |
| v0.2 | Proper two-way merge when both sides edit at once |
| v0.3 | Git status, diff, commit and push buttons |
| v0.4 | Run the file and tests, stream output to the phone |
| v0.5 | Reach the PC from anywhere (Tailscale) |
| v0.6 | PyCharm plugin in Kotlin: show the phone's cursor, open files automatically |
| v1.0 | Cloud mode while the PC is off |
