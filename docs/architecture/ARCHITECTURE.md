# Architecture

Tether lets you edit a project on your PC from your phone. Two apps talk over one
documented protocol:

```
┌──────────────────────┐   HTTP + WebSocket    ┌───────────────────────────┐   files   ┌──────────────┐
│ apps/web             │ ────────────────────▶ │ apps/desktop-agent        │ ────────▶ │ your project │
│ phone app (TS/React) │ ◀──────────────────── │ FastAPI server on your PC │ ◀──────── │ (PyCharm)    │
└──────────────────────┘  packages/protocol    └───────────────────────────┘   polling └──────────────┘
```

- **apps/desktop-agent** owns the files. It is the only thing that touches the disk.
- **apps/web** is the phone app: a Next.js static export the agent serves. It keeps no
  data of its own. It replaces **apps/mobile-web** (the v0.1 page, still the default
  until the new app is verified on a phone, ADR 0002).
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

## Phone app (apps/web): layers and features

Next.js static export, React, TypeScript, client components only (ADR 0002).

```
src/
├── app/            the page, the shell and the flows that cross features
│   └── (app)/
│       ├── page.tsx        starts the session, picks Connecting / NoComputer / the views
│       ├── _session/       session.ts: socket + stores + message routing + open/create/rename/delete
│       └── _shell/         header, bottom navigation, view state, dialog host
├── core/           plumbing with no product knowledge
│   ├── socket/         WebSocket client with reconnect, typed protocol messages
│   ├── api/            fetch wrapper that adds the token
│   ├── session/        the link token
│   ├── store/          createStore + useStore (tiny observable store)
│   ├── paths.ts        path helpers
│   └── viewport.ts     keeps the app above the iOS keyboard
├── features/       one folder per feature: store.ts, api.ts, screens/, components/
│   ├── connection/     status pill, Connecting, Offline banner, NoComputer
│   ├── explorer/       file tree, search, file menu
│   └── editor/         sync store (seq ordering), editor screen, editing commands
├── components/     shared UI: Button, GlassCard, Input, Toggle, Tile, Dialog, Toast, Logo, ...
└── design/         tokens.css (every colour, size, radius, texture), icons, fonts
```

Rules:
- **Features don't import each other.** Flows that span features live in
  `app/(app)/_session/session.ts`; screens get what they need as props.
- **Stores hold state and have no DOM access.** Screens render; a screen never calls
  the network, it calls its store or a callback, and the store or session calls
  `api.ts` or the socket.
- **Every value comes from `design/tokens.css`.** One CSS Module per component.
  The design boards' HTML and CSS are the reference; don't guess.
- **Tests** sit in `tests/` mirroring `src/`: Vitest and React Testing Library in jsdom.

### A request, end to end: the phone renames the open file

1. FileMenu → `session.renameFile(path)` asks for the new name (`askForPath`).
2. The sync store flushes pending edits under the old name and holds new ones.
3. The socket sends `rename`. The agent handles messages in order, so the flushed
   write lands first.
4. `renamed` arrives → the explorer store swaps the path, the sync store releases
   writes under the new name, a toast confirms. An `error` with `op: "rename"`
   releases them under the old name instead.

## Mobile web (legacy): features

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
| Git status, diff, commit (v0.3) | `modules/git/`, `infrastructure/git/git_cli.py`, `api/routers/git.py`, `api/schemas/git.py` | `apps/web/src/features/git/` |
| Run files and tests (v0.4) | `modules/terminal/`, `infrastructure/process/runner.py`, `api/routers/terminal.py` | `apps/web/src/features/run/` |
| Reach the PC from anywhere (v0.5) | `infrastructure/transport/` (Tailscale) | `apps/web/src/features/pairing/` |
| Several projects | `modules/repositories/`, `api/routers/repositories.py` | `apps/web/src/features/explorer/` (project picker) |
| Editor settings | | `apps/web/src/features/settings/` |
| Proper merge (v0.2) | `modules/sync/` (replace last-write-wins) | `apps/web/src/features/editor/store.ts` |

Adding a feature on the agent: write the service in `modules/<name>/`, any new
adapter in `infrastructure/`, a router in `api/routers/`, register it in
`main.create_app()`, describe its messages in `packages/protocol/`, and add tests
in `tests/unit` and `tests/api`.
