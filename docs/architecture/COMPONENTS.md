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
| `modules/sync/` | `SyncService` (what each phone has) and `SyncSession` (open file, seq ordering, PC-change detection); `events.py` builds agent → phone messages |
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
| `features/editor/commands.ts` | Smart Enter, Tab/outdent, quote fixing (textarea; CodeMirror in step 1.4) |
| `features/editor/screens/EditorScreen.tsx` | Path row, code area, status, code keys |
| `components/*` | Shared UI from the design boards (Button, Dialog, PathDialog, ConfirmDialog, FileIcon, ...) |
| `design/tokens.css` | Every colour, size, radius and texture |
| `design/icons.tsx`, `design/fonts.ts` | Line icons; IBM Plex via `next/font` |

## apps/mobile-web/src (legacy, removed once apps/web is verified)

| Path | Responsibility |
|---|---|
| `app/main.js` | Entry point: creates services, wires features, routes agent messages and `[data-action]` clicks; open/create/rename/delete flows |
| `app/router.js` | `showView()` between the files and editor screens |
| `app/layout.css` | App shell, views, shared header and toolbar |
| `features/explorer/explorer.js` | `loadFiles()`: fetch, store, render |
| `features/explorer/api.js` | `fetchFiles()` |
| `features/explorer/store.js` | File list state: search, add, replace after rename, remove after delete |
| `features/explorer/components/FileList.*` | Rows with open, ✎ rename and 🗑 delete buttons |
| `features/editor/store.js` | Sync state of the open file (seq / sentSeq / ackedSeq), debounced writes, holding writes during a rename or delete |
| `features/editor/components/CodeEditor.*` | Textarea: smart Enter, Tab/outdent, smart quotes; exports editing commands |
| `features/editor/components/Keybar.*` | Extra coding keys above the keyboard |
| `features/editor/components/StatusBar.*` | Cursor position and sync status text |
| `features/connections/components/ConnectionStatus.*` | "PC connected / offline" pill |
| `shared/components/PathDialog.*` | Path prompt for New file and Rename, with inline validation |
| `shared/components/ConfirmDialog.js` | Yes/no dialog for Delete (reuses the `.dialog` styles) |
| `shared/components/Toast.*`, `Notice.*` | Status messages; full-page notice |
| `shared/utils/dom.js` | `$`, `el` |
| `shared/utils/paths.js` | Pure path helpers (tested in `tests/paths.test.js`) |
| `shared/utils/viewport.js` | Keeps the layout above the iOS keyboard |
| `services/apiClient.js` | `fetch` wrapper that adds the token |
| `services/socketClient.js` | WebSocket with auto-reconnect |
| `styles/variables.css` | Design tokens: every color, size, radius (light and dark) |
| `styles/globals.css` | Reset and plain element styles |
| `styles/index.css` | The single stylesheet `index.html` loads; imports all the others |
