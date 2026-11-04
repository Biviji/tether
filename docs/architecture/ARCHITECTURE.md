# Architecture

Tether lets you edit a project on your PC from your phone. Two apps talk over one
documented protocol:

```
┌──────────────────────┐   HTTP + WebSocket    ┌───────────────────────────┐   files   ┌──────────────┐
│ apps/mobile-web      │ ────────────────────▶ │ apps/desktop-agent        │ ────────▶ │ your project │
│ phone editor (JS)    │ ◀──────────────────── │ FastAPI server on your PC │ ◀──────── │ (PyCharm)    │
└──────────────────────┘  packages/protocol    └───────────────────────────┘   polling └──────────────┘
```

- **apps/desktop-agent** owns the files. It is the only thing that touches the disk.
- **apps/mobile-web** is a static page the agent serves. It keeps no data of its own.
- **packages/protocol** is the contract between them. Change it first, then both apps.

## Desktop agent: layers

```
src/
├── main.py            composition root: builds services, creates the app, CLI
├── config.py          Settings (defaults → env vars → CLI flags)
├── api/               HTTP / WebSocket layer   ── talks to the outside world
├── modules/           business logic           ── the rules
├── infrastructure/    adapters                 ── disk, watcher, network
└── core/              cross-cutting            ── errors, security, logging
```

**The dependency rule:** each layer may only import the layers below it.

```
api  ──▶  modules  ──▶  infrastructure  ──▶  core
 └──────────┴──────────────────┴─────────────▶ core, config
```

- `modules` never imports `api`. A service doesn't know if it was called over a
  WebSocket, HTTP, a CLI or a test, so the same rules apply everywhere.
- `infrastructure` never imports `modules`. Adapters are dumb, so they can be swapped
  (polling → OS file events, LAN → relay) without touching business logic.
- `main.py` is the only file that picks implementations ("FileService gets a
  LocalFileSystem"). Tests build their own combinations instead.

### Errors

Modules raise subclasses of `core.errors.AppError`. Each has a user-facing
`message` and a stable `code` (`invalid`, `not_found`, `conflict`, `unsupported`).
The API layer turns them into `error` events or HTTP statuses. Any other exception
is a bug: it's logged, and the connection keeps going.

### A request, end to end: the phone renames a file

1. `api/routers/sync.py` receives `{"type": "rename", ...}` and validates it with `api/schemas/sync.py`.
2. It calls `SyncSession.rename()` in `modules/sync/service.py`.
3. That calls `FileService.rename()` in `modules/files/service.py`, which checks the
   paths with `infrastructure/filesystem/path_validator.py` and moves the file with `local_fs.py`.
4. `SyncSession` moves its own state (seq, watched file) to the new name and returns
   a `renamed` event built by `modules/sync/events.py`.
5. The router sends it. If any step raised an `AppError`, the router sends an `error` event instead.

## Mobile web: features

Plain ES modules, no framework, no build step. The layout follows the usual
feature-folder structure, so moving to React or another framework later means
rewriting components, not reorganising the app.

```
src/
├── app/          entry point (main.js), screen switching (router.js), app shell CSS
├── features/     one folder per feature: components/, api.js, store.js
│   ├── explorer/       file list, search
│   ├── editor/         textarea, keybar, status bar, sync state
│   └── connections/    connection status pill
├── shared/       used by several features: components/ (dialog, toast), utils/
├── services/     apiClient (HTTP), socketClient (WebSocket)
└── styles/       variables.css (design tokens), globals.css, index.css (imports all CSS)
```

Rules:
- **Features don't import each other.** Flows that span features (open a file
  from the explorer in the editor, rename the open file) live in `app/main.js`.
- **Stores hold state, components touch the DOM.** `store.js` files have no DOM
  access; components subscribe to them or are called by the app.
- **Each component's CSS sits next to it** and is listed in `styles/index.css`.
  Every value comes from a variable in `styles/variables.css`.

## Where future features go

These are on the roadmap and have a place reserved. Nothing is created until
there's real code for it; empty placeholder files just go stale.

| Feature (roadmap) | Agent | Phone |
|---|---|---|
| Git status, diff, commit (v0.3) | `modules/git/`, `infrastructure/git/git_cli.py`, `api/routers/git.py`, `api/schemas/git.py` | `features/git/` (GitStatus, DiffViewer, CommitForm) |
| Run files and tests (v0.4) | `modules/terminal/`, `api/routers/terminal.py` | `features/terminal/` |
| Reach the PC from anywhere (v0.5) | `infrastructure/transport/relay.py` (implements `Transport`) | `features/connections/` (PairingScreen) |
| Several projects | `modules/repositories/`, `api/routers/repositories.py` | `features/explorer/` (project picker) |
| Saved settings, history | `infrastructure/persistence/sqlite.py` | `features/settings/` |
| Proper merge (v0.2) | `modules/sync/` (replace last-write-wins) | `features/editor/store.js` |

Adding a feature on the agent: write the service in `modules/<name>/`, any new
adapter in `infrastructure/`, a router in `api/routers/`, register it in
`main.create_app()`, describe its messages in `packages/protocol/`, and add tests
in `tests/unit` and `tests/api`.
