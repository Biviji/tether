# Phone ↔ agent protocol (v0.1)

The contract between `apps/mobile-web` and `apps/desktop-agent`. Both sides must follow it, and
changing it means updating both. It's written down three ways:

| File | Covers | Read by |
|---|---|---|
| `PROTOCOL.md` (this file) | everything, in words, including the ordering rules | people |
| `events.schema.json` | every WebSocket message, as JSON Schema | tools, tests, future codegen |
| `openapi.yaml` | the HTTP endpoints | tools, API clients |

The agent's implementations are `src/api/schemas/` (incoming) and `src/modules/sync/events.py` (outgoing).

## WebSocket

One WebSocket at `/ws?t=<token>`. A wrong token is refused before the handshake completes.
Each frame is one JSON object with a `type`. Paths are always relative to the project root and use `/`.
Unknown extra fields are ignored, so either side can add optional fields without breaking the other.

### Phone → agent
| type | fields | meaning |
|---|---|---|
| `open` | `path`, `create?`, `resume?` | Start editing a file (creates it if `create` is true). The agent starts watching it. `resume` marks a re-open after a reconnect. |
| `write` | `path`, `content`, `seq` | Full file contents. `seq` is an integer that must increase; older writes are ignored. |
| `close` | | Stop watching the open file. |
| `rename` | `path`, `to` | Rename or move a file. `to` may change the folder; missing folders are created. Fails if `to` already exists. |
| `delete` | `path` | Delete a file (not a folder). If it was the open file, the agent stops watching it. |
| `ping` | | Keep-alive. |

### Agent → phone
| type | fields | meaning |
|---|---|---|
| `opened` | `path`, `content` | Current file contents. |
| `ack` | `path`, `seq` | That write is on disk. |
| `external` | `path`, `content` | The file changed on the PC (e.g. edited in PyCharm). |
| `renamed` | `from`, `to` | The rename is done. If `from` was the open file, the agent now watches `to`. |
| `deleted` | `path` | The file is gone. |
| `error` | `code`, `message`, `op?` | Something failed. `message` is for people; `code` is for code; `op` is the `type` of the request that failed. |
| `pong` | | Reply to `ping`. |

Error codes: `invalid` (bad path or message), `not_found`, `conflict` (e.g. the name is taken),
`unsupported` (binary, non-UTF-8 or too large), `error` (anything else, e.g. a locked file).

### Rules
- Full-content writes, debounced on the phone (150 ms). Simple and safe for source files under 1 MB;
  v0.2 can switch to diffs.
- Conflicts: if both sides edit before syncing, the phone wins (last write wins). v0.2 replaces this with a merge.
- Line endings: the agent keeps a file's existing CRLF/LF style; the phone always sees LF.
- Order: the agent handles messages strictly in the order they arrive on one socket.
- Renaming the open file: the phone first sends any pending `write` under the old name, then `rename`,
  and holds new writes until `renamed` (or an `error` with `op: "rename"`) arrives. Because of the
  ordering rule, a write can never recreate the old file. `seq` carries over to the new name.
- Deleting the open file works the same way: the phone holds writes until `deleted` (or an `error`
  with `op: "delete"`) arrives, so a late write can't bring the file back.

## HTTP

See `openapi.yaml` for the exact shapes.

| Endpoint | Token | Returns |
|---|---|---|
| `GET /?t=` | yes | the phone page (`apps/mobile-web/index.html`) |
| `GET /src/*` | no | the page's scripts and styles (`apps/mobile-web/src/`); they contain no secrets |
| `GET /api/files?t=` | yes | `{ root, files }` |
| `GET /health` | no | `{ ok: true }` |
