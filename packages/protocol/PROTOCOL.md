# Phone ↔ agent protocol (v0.1)

Transport: one WebSocket at `/ws?t=<token>`. Each frame is one JSON object with a `type`.
Paths are always relative to the project root and use `/`.

## Phone → agent
| type | fields | meaning |
|---|---|---|
| `open` | `path`, `create?` | Start editing a file (creates it if `create` is true). The agent starts watching it. |
| `write` | `path`, `content`, `seq` | Full file contents. `seq` must increase; older writes are ignored. |
| `close` | | Stop watching the open file. |
| `rename` | `path`, `to` | Rename or move a file. `to` may change the folder; missing folders are created. Fails if `to` already exists. |
| `ping` | | Keep-alive. |

## Agent → phone
| type | fields | meaning |
|---|---|---|
| `opened` | `path`, `content` | Current file contents. |
| `ack` | `path`, `seq` | That write is on disk. |
| `external` | `path`, `content` | The file changed on the PC (e.g. edited in PyCharm). |
| `renamed` | `from`, `to` | The rename is done. If `from` was the open file, the agent now watches `to`. |
| `error` | `message`, `op?` | Something failed; human-readable. `op` is the `type` of the request that failed. |
| `pong` | | Reply to `ping`. |

## Rules
- Full-content writes, debounced on the phone (150 ms). Simple and safe for source files under 1 MB;
  v0.2 can switch to diffs.
- Conflicts: if both sides edit before syncing, the phone wins (last write wins). v0.2 replaces this with a merge.
- Line endings: the agent keeps a file's existing CRLF/LF style; the phone always sees LF.
- Renaming the open file: the phone first sends any pending `write` under the old name, then `rename`,
  and holds new writes until `renamed` (or an `error` with `op: "rename"`) arrives. Messages on the
  socket are handled in order, so a write can never recreate the old file. `seq` carries over to the new name.

HTTP: `GET /?t=` serves the phone page, `GET /css/*` and `GET /js/*` serve its stylesheets and scripts
(no token; they contain no secrets), `GET /api/files?t=` lists files, `GET /health` is a liveness check.
