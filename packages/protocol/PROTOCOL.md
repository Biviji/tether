# Phone ↔ agent protocol (v0.3)

The contract between `apps/web` (the phone app) and `apps/desktop-agent`. Both sides must follow it, and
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

The first frame on every connection is `hello` from the agent, sent right after the handshake
and before any reply. The phone can use it to check the protocol version, show which agent and
project it is connected to, and know that a reconnect has completed.

### Phone → agent
| type | fields | meaning |
|---|---|---|
| `open` | `path`, `create?`, `resume?` | Start editing a file (creates it if `create` is true). The agent starts watching it. `resume` marks a re-open after a reconnect. |
| `write` | `path`, `content`, `seq`, `base?`, `saved?`, `client?` | Full file contents. `seq` is an integer that must increase; older writes are ignored. The rest is for merging, see below. |
| `close` | | Stop watching the open file. |
| `rename` | `path`, `to` | Rename or move a file. `to` may change the folder; missing folders are created. Fails if `to` already exists. |
| `delete` | `path` | Delete a file (not a folder). If it was the open file, the agent stops watching it. |
| `ping` | | Keep-alive. |

### Agent → phone
| type | fields | meaning |
|---|---|---|
| `hello` | `protocol`, `agent`, `root` | Always the first frame. `protocol` is this document's version (`"0.3"`), `agent` the agent's version, `root` the project folder name. |
| `opened` | `path`, `content`, `base` | Current file contents. |
| `ack` | `path`, `seq`, `base`, `content?`, `conflicts?` | That write is on disk. `content` is there when it was merged with changes from the PC. |
| `external` | `path`, `content`, `base` | The file changed on the PC (e.g. edited in PyCharm). |
| `renamed` | `from`, `to` | The rename is done. If `from` was the open file, the agent now watches `to`. |
| `deleted` | `path` | The file is gone. |
| `error` | `code`, `message`, `op?` | Something failed. `message` is for people; `code` is for code; `op` is the `type` of the request that failed. |
| `pong` | | Reply to `ping`. |

Error codes: `invalid` (bad path or message), `not_found`, `conflict` (e.g. the name is taken),
`unsupported` (binary, non-UTF-8 or too large), `error` (anything else, e.g. a locked file).

### Versions
`protocol` is `"<major>.<minor>"`. A minor bump only adds optional fields or new message types, so
a phone that knows `0.2` keeps working with a `0.3` agent; it should ignore message types it doesn't know.
A major bump is a breaking change: the phone should tell the user to update instead of guessing.
An agent that sends no `hello` speaks v0.1.

| Version | Change |
|---|---|
| 0.1 | First version: open, write, rename, delete, external changes. |
| 0.2 | `hello` is sent first on every connection. |
| 0.3 | `base`, `saved`, `client`, and merged `ack`s: edits on both sides are merged. |

### Rules
- Full-content writes, debounced on the phone (150 ms). Simple and safe for source files under 1 MB.
- Edits on both sides are merged (next section). A `write` without `base` (a phone older than 0.3) still replaces the file.
- Line endings: the agent keeps a file's existing CRLF/LF style; the phone always sees LF.
- Order: the agent handles messages strictly in the order they arrive on one socket.
- Renaming the open file: the phone first sends any pending `write` under the old name, then `rename`,
  and holds new writes until `renamed` (or an `error` with `op: "rename"`) arrives. Because of the
  ordering rule, a write can never recreate the old file. `seq` carries over to the new name.
- Deleting the open file works the same way: the phone holds writes until `deleted` (or an `error`
  with `op: "delete"`) arrives, so a late write can't bring the file back.

### Merging
Every text the agent sends or saves gets a version label, `base`. Labels are unique: the same
text sent twice gets two. The phone only stores and returns them:

- `base`: the version of the last text it **took over** (from `opened`, `external` or a merged `ack`).
- `saved`: the version of the last text it knows is on disk: `base`, or a later `ack` without `content`.
- `client`: a random id, the same for as long as the app runs.

On a `write` with a `base` the agent compares the file on disk with the phone's text:

1. Disk is still `saved`: nobody else touched it, the write is saved as it is.
2. Otherwise three-way merge, line by line. The common ancestor is this client's previous write if it
   has the same `base` (the phone kept typing on top of it), else the text labelled `base`.
   That makes lost `ack`s and reconnects safe.
3. Lines only one side changed come from that side. Where both changed the same lines, both are kept:
   ```
   <<<<<<< phone
   the phone's lines
   =======
   the PC's lines
   >>>>>>> PC
   ```
4. The agent doesn't know the ancestor any more (it restarted): it keeps every line of both sides,
   marking those that differ.

The phone takes over a merged `ack` only if nothing was typed since that `seq`. If something was, it
ignores the `content` and keeps its old `base`; its next write is merged again, from the original
inputs, so markers don't pile up. It also ignores `external` while it has unsaved edits.

The agent reads, merges and writes without locking the file, so a program on the PC that saves in
that same instant can still overwrite the result. An editor with unsaved text of its own decides
for itself what to do when the file changes on disk.

## HTTP

See `openapi.yaml` for the exact shapes.

| Endpoint | Token | Returns |
|---|---|---|
| `GET /` | no | the phone page, `index.html` of the static export. It reads `?t=` itself and explains a missing or refused link |
| `GET /_next/*`, `/brand/*`, ... | no | any file of the static export (`apps/web/out/`). Hashed `/_next/static/*` files are cached for a year |
| `GET /<view>/` | no | any other page-like path falls back to `index.html`, so client-side views survive a reload |
| `GET /api/files?t=` | yes | `{ root, files }` |
| `GET /health` | no | `{ ok: true }` |
