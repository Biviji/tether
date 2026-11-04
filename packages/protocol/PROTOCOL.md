# Phone ↔ agent protocol (v0.1)

Transport: one WebSocket at `/ws?t=<token>`. Each frame is one JSON object with a `type`.
Paths are always relative to the project root and use `/`.

## Phone → agent
| type | fields | meaning |
|---|---|---|
| `open` | `path`, `create?` | Start editing a file (creates it if `create` is true). The agent starts watching it. |
| `write` | `path`, `content`, `seq` | Full file contents. `seq` must increase; older writes are ignored. |
| `close` | | Stop watching the open file. |
| `ping` | | Keep-alive. |

## Agent → phone
| type | fields | meaning |
|---|---|---|
| `opened` | `path`, `content` | Current file contents. |
| `ack` | `path`, `seq` | That write is on disk. |
| `external` | `path`, `content` | The file changed on the PC (e.g. edited in PyCharm). |
| `error` | `message` | Something failed; human-readable. |
| `pong` | | Reply to `ping`. |

## Rules
- Full-content writes, debounced on the phone (150 ms). Simple and safe for source files under 1 MB;
  v0.2 can switch to diffs.
- Conflicts: if both sides edit before syncing, the phone wins (last write wins). v0.2 replaces this with a merge.
- Line endings: the agent keeps a file's existing CRLF/LF style; the phone always sees LF.
HTTP: `GET /?t=` serves the phone page, `GET /css/*` and `GET /js/*` serve its stylesheets and scripts
(no token; they contain no secrets), `GET /api/files?t=` lists files, `GET /health` is a liveness check.
