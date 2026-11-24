# Components

What each file is responsible for. If you're unsure where new code goes, find the
closest entry here.

## apps/desktop-agent/src

| Path | Responsibility |
|---|---|
| `main.py` | CLI (`python src/main.py <project>`), `build_services()` (which implementation backs what), `create_app()` |
| `config.py` | `Settings`: limits, port, paths, ignored folders. Defaults → `TETHER_*` env vars → CLI flags |
| **api/** | |
| `api/dependencies.py` | `Services` container on `app.state`, `get_services`, `require_token` |
| `api/routers/health.py` | `GET /health` |
| `api/routers/files.py` | `GET /api/files` |
| `api/routers/sync.py` | `/ws`: one `SyncSession` per phone, message parsing, error → `error` event, PC-change watcher |
| `api/routers/web.py` | Serves `index.html` (token) and `/src/*` assets (no token, correct MIME, no-cache) |
| `api/schemas/file.py` | `FileListResponse` |
| `api/schemas/sync.py` | Pydantic models for every phone → agent message |
| **modules/** | |
| `modules/files/` | `FileService`: list, read, write, create, rename, delete; size/binary/UTF-8 rules; CRLF preservation |
| `modules/sync/` | `SyncService` (texts phones build on), `merge.py` (three-way merge) and `SyncSession` (open file, seq ordering, PC-change detection); `events.py` builds agent → phone messages |
| `modules/auth/` | Token file (load, create, rotate) and `AuthService.is_authorized` |
| `modules/connections/` | Pairing URL for a `Transport`; registry of connected phones |
| **infrastructure/** | |
| `infrastructure/filesystem/path_validator.py` | The security boundary: no path leaves the project or enters an excluded folder |
| `infrastructure/filesystem/local_fs.py` | Raw disk I/O (walk, read, in-place write, move) |
| `infrastructure/watcher/file_watcher.py` | `PollingWatcher`: runs a check every N seconds |
| `infrastructure/transport/base.py` | `Transport` interface: how the phone reaches the PC |
| `infrastructure/transport/lan.py` | `LanTransport`: this PC's Wi-Fi address |
| **core/** | |
| `core/errors.py` | `AppError` and its categories (`ValidationError`, `NotFoundError`, `ConflictError`, `UnsupportedError`) |
| `core/security.py` | Token generation, constant-time comparison, content hashing |
| `core/logging.py` | `setup_logging`, `get_logger` (everything under the `tether` logger) |

## apps/web/src

| Path | Responsibility |
|---|---|
| `app/layout.tsx` | Root layout: fonts, viewport, global CSS |
| `app/(app)/page.tsx` | Starts the session; shows Connecting, NoComputer or the views, the pill and the offline banner |
| `app/(app)/_session/session.ts` | Socket + stores; routes agent messages; open, create, rename, delete, copy path, retry |
| `app/(app)/_shell/AppShell.tsx` | Header, view area, bottom navigation, toasts and dialogs |
| `app/(app)/_shell/navigation.ts` | Which view is showing (client state, no routes) |
| `app/(app)/_shell/dialogs.tsx` | `askForPath()` / `askToConfirm()` promises and the host that renders them |
| `core/socket/socket.ts` | WebSocket with reconnect (500 ms → 8 s), retry now, typed send |
| `core/socket/protocol.ts` | Message types from `packages/protocol`, parsing, version check |
| `core/api/client.ts` | `fetch` wrapper that adds the token; `ApiError` tells a refused link from an unreachable PC |
| `core/session/token.ts` | Reads `?t=` once, keeps it, removes it from the address bar |
| `core/store/createStore.ts` | Observable store and `useStore()` hook |
| `core/paths.ts` | Pure path helpers |
| `core/viewport.ts` | Sizes the app to the visual viewport (iOS keyboard) |
| `features/connection/store.ts` | connecting / online / offline / no-token / unauthorized / incompatible |
| `features/connection/components/StatusPill.tsx` | The header pill in the board's four tones |
| `features/connection/components/OfflineBanner.tsx` | "Can't reach your PC" with countdown and Retry now |
| `features/connection/screens/*` | Connecting and NoComputer screens |
| `features/explorer/store.ts` | File list, open folders, search text; updates after confirmed changes |
| `features/explorer/tree.ts` | Flat list → visible tree rows; search results |
| `features/explorer/components/FileTree.tsx` | Tree rows; tap opens, long press or ... opens the menu |
| `features/explorer/components/FileMenu.tsx` | Open, New file here, Rename, Copy path, Delete |
| `features/explorer/screens/FilesScreen.tsx` | Search, tools, summary, tree |
| `features/editor/store.ts` | Text and sync state of the open file: seq / sentSeq / ackedSeq, debounced writes, held writes |
| `features/editor/commands.ts` | Editing rules as CodeMirror commands: smart Enter, Tab/outdent, smart backspace, auto-close pairs, caret moves, quote fixing |
| `features/editor/codemirror/setup.ts` | CodeMirror 6 extensions: languages by file type, token theme, highlighting, gutter, hardware keys |
| `features/editor/codemirror/conflicts.ts` | Colours conflict markers and both sides |
| `features/editor/codemirror/CodeEditor.tsx` | The editor component: one state per file, PC edits applied as a minimal diff outside the undo history |
| `features/editor/screens/EditorScreen.tsx` | Path row, code area, status, suggestions, code keys |
| `features/editor/suggest.ts` | Word completion from the file and the language's keywords, typo tolerant; likely next letters |
| `features/editor/keyboard/Keyboard.tsx` | The Main and Letters keyboards: long press, repeat, space drag, shift |
| `features/editor/keyboard/targeting.ts` | Which key a touch meant: nearest key, larger targets for likely letters |
| `features/editor/keyboard/SuggestionBar.tsx` | The strip of three completions above the keys |
| `features/editor/keyboard/EditorToolbar.tsx` | Undo, Redo, Find, Save, Run |
| `components/*` | Shared UI from the design boards (Button, Dialog, PathDialog, ConfirmDialog, FileIcon, ...) |
| `design/tokens.css` | Every colour, size, radius and texture |
| `design/icons.tsx`, `design/fonts.ts` | Line icons; IBM Plex via `next/font` |
