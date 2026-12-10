# Phone ↔ agent protocol (v0.8)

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
| `mkdir` | `path` | Create an empty folder, and any missing folders above it. Fails if `path` already exists. |
| `ping` | | Keep-alive. |
| `run.start` | `id`, `kind`, `path?`, `command?`, `cwd?` | Run a file, the tests or a command on the PC, see "Running code". |
| `run.stop` | `id` | Stop that run. |

### Agent → phone
| type | fields | meaning |
|---|---|---|
| `hello` | `protocol`, `agent`, `root` | Always the first frame. `protocol` is this document's version (`"0.4"`), `agent` the agent's version, `root` the project folder name. |
| `opened` | `path`, `content`, `base` | Current file contents. |
| `ack` | `path`, `seq`, `base`, `content?`, `conflicts?` | That write is on disk. `content` is there when it was merged with changes from the PC. |
| `external` | `path`, `content`, `base` | The file changed on the PC (e.g. edited in PyCharm). |
| `renamed` | `from`, `to` | The rename is done. If `from` was the open file, the agent now watches `to`. |
| `deleted` | `path` | The file is gone. |
| `made` | `path` | The new folder is on disk. |
| `error` | `code`, `message`, `op?` | Something failed. `message` is for people; `code` is for code; `op` is the `type` of the request that failed. |
| `pong` | | Reply to `ping`. |
| `run.approval` | `id`, `command`, `cwd` | The run waits for someone at the PC to allow it. |
| `run.start` | `id`, `command`, `cwd`, `started` | The run has started. |
| `run.output` | `id`, `data`, `at` | Output, in order. `at` is how many characters came before `data`. |
| `run.exit` | `id`, `reason`, `code`, `duration`, `message?`, `error?` | The run is over, or never started. |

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
| 0.4 | Git over HTTP (`/api/git/*`, see "Git"). The WebSocket is unchanged. |
| 0.5 | Running code: `run.*` messages and `/api/run/*` history. |
| 0.6 | Syntax check of C and C++: `POST /api/check`. The WebSocket is unchanged. |
| 0.7 | `POST /api/check` also checks Python, JavaScript, TypeScript, Java, Go, Rust, Ruby, PHP, Lua, shell and PowerShell. |
| 0.8 | `mkdir` and `made`: create an empty folder. `GET /api/files` also lists `folders`, empty ones included. |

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

### Running code
The phone can run things on the PC and watch the output live. Runs belong to the agent, not to a
connection: a run keeps going when the phone disconnects, and every `run.*` message from the agent
goes to every connected phone. One run at a time.

`run.start` picks what to run with `kind`:

| `kind` | runs |
|---|---|
| `file` | `path` with the program for its type, see below |
| `tests` | the project's tests: `python -m pytest -q`, limited to `path` when given. Without a Python test setup, the file at the project root picks instead: `Cargo.toml` → `cargo test`, `go.mod` → `go test ./...`, `pom.xml` → `mvn test`, `build.gradle(.kts)` → `gradle test`, `*.sln`/`*.csproj` → `dotnet test`, a `package.json` test script → `npm test` |
| `command` | `command`, a command line typed on the phone |

Run file uses the first installed program for the file's type:

| files | runs |
|---|---|
| `.py` | `python` |
| `.js` `.mjs` `.cjs` `.ts` `.mts` `.cts` | `node` (TypeScript needs Node 23.6+) |
| `.rb` `.php` `.pl` `.lua` `.r` `.jl` `.exs` `.sh` | `ruby`, `php`, `perl`, `lua`, `Rscript`, `julia`, `elixir`, `bash` |
| `.ps1` | `pwsh` or `powershell -NoProfile -ExecutionPolicy Bypass -File` |
| `.go` `.java` `.dart` `.swift` `.cs` | `go run`, `java` (11+), `dart run`, `swift`, `dotnet run` (.NET 10+) |
| `.c` | compiled with `gcc`, `clang` or `cc`, then run |
| `.cpp` `.cc` `.cxx` `.c++` | compiled with `g++`, `clang++` or `c++`, then run |
| `.rs` | `cargo run` in a Cargo project (`--bin`/`--example` for `src/bin/` and `examples/`), else compiled with `rustc`, then run |

A compiled file is built into the agent's build folder (`~/.remote-ide/build`), never into the
project. Its run's `command` shows both steps, e.g. `g++ main.cpp -o ~/.remote-ide/build/…/main.exe && ~/.remote-ide/build/…/main.exe`;
the program runs only when the compiler exits with 0, and the run's `code` is that of the last step
that ran. It is still one run: one `run.start` and one `run.exit`.

In **practice mode** (an agent setting, see docs/DEVELOPMENT.md) only `kind: "file"` runs. The file
is copied alone into an empty folder and run there, so it can't reach the project's other files.
`tests` and `command` end at once in `run.exit` with `reason: "failed"` and `error: "unsupported"`,
and runs stop after 10 seconds (`reason: "timeout"`).

`id` is chosen by the phone: 1 to 64 letters, digits, `-` or `_`, new for each run. `cwd` is the
folder to run in, project-relative (default: the project root); it can't be inside `.git` or outside
the project. When the project has a `.venv` or `venv`, it is used as if activated. A command line is
split on spaces, with `"…"` or `'…'` around an argument that has spaces in it. There is no shell:
`|`, `>`, `&&` and `*` are passed to the program as they are.

Each run is checked against the rules for its folder before it starts:

- **Allowed** runs start at once. Built in: whatever Run file and Tests start (they run the project's
  own files and tests), `python <file>.py`, `node <file>.js` (a file inside the
  project), `python -m pytest`, `pytest`, `python -m unittest`, `npm test`, `npm start` and `npm run <script>`,
  each with any further arguments. Plus whatever was "always" allowed on the PC.
- **Blocked** runs never start: e.g. `rm -rf`, `format`, `shutdown`.
- Anything else **asks** on the PC. The agent sends `run.approval` and asks in its terminal: allow once,
  always allow that command in this project, or deny. No answer within 2 minutes, or no terminal to
  ask in, is a denial.

Then the agent sends, to every phone:

1. `run.approval` if it asks, then
2. `run.start` once the program is running, with the command line it runs and `started` (ISO 8601),
3. `run.output` chunks (stdout and stderr together, as text), then
4. exactly one `run.exit`.

Every `run.start` request ends in exactly one `run.exit`, also when it never started. `reason`:

| reason | meaning |
|---|---|
| `exited` | the program ended by itself; `code` is its exit code |
| `stopped` | `run.stop` |
| `timeout` | it ran longer than the time limit (30 minutes) and was stopped |
| `denied` | not allowed on the PC; `message` says why |
| `blocked` | the rules forbid it |
| `failed` | it couldn't start; `message` says why and `error` is a code: `busy` (another run is going), `invalid`, `not_found`, `unsupported` (e.g. no interpreter for that file) or `error` |

`code` is null unless `reason` is `exited`. `duration` is in seconds. Stopping ends the program and
everything it started. A refused start (`failed` or `blocked` before anything ran) only goes to the
phone that asked. A `run.stop` for a run that is over is ignored.

## HTTP

See `openapi.yaml` for the exact shapes.

| Endpoint | Token | Returns |
|---|---|---|
| `GET /` | no | the phone page, `index.html` of the static export. It reads `?t=` itself and explains a missing or refused link |
| `GET /_next/*`, `/brand/*`, ... | no | any file of the static export (`apps/web/out/`). Hashed `/_next/static/*` files are cached for a year |
| `GET /<view>/` | no | any other page-like path falls back to `index.html`, so client-side views survive a reload |
| `GET /api/files?t=` | yes | `{ root, files, folders }` |
| `/api/git/*?t=` | yes | git, see below |
| `/api/run/*?t=` | yes | run history, see below |
| `POST /api/check?t=` | yes | syntax check, see below |
| `GET /health` | no | `{ ok: true }` |

A failed `/api/*` request answers with a non-2xx status and `{ code, message }`, the same `code`s
and the same meaning of `message` as the WebSocket's `error` (400 `invalid`, 404 `not_found`,
409 `conflict` and the git codes, 422 `unsupported`, 504 `timeout`, 500 `error`). A wrong token is a plain 403.

### Git
Git runs on the PC with its own `git` and the user's existing credentials, in the project folder.
These are HTTP requests rather than WebSocket messages because they reply once and a push or pull
can take seconds; the agent runs them beside live editing, never in front of it, and one at a time.
After a pull or checkout the open file's new text arrives as a normal `external`.

Paths are project-relative like everywhere else. When the repository is bigger than the project
(the project is a subfolder), only changes inside the project are listed, staged and diffed.

| Name | Request | Reply |
|---|---|---|
| `git.status` | `GET /api/git/status` | `Status` |
| `git.diff` | `GET /api/git/diff?path=&staged=` | `Diff` of the working copy (`staged=false`) or the staged change |
| `git.stage` | `POST /api/git/stage` `{ paths, staged? }` | `Status`. `staged: false` unstages. |
| `git.commit` | `POST /api/git/commit` `{ message }` | `Commit`: commits what is staged |
| `git.push` | `POST /api/git/push` | `{ remote, target, commits, head, url }`. Sets the upstream on a branch's first push. |
| `git.pull` | `POST /api/git/pull` | `{ target, commits }`: merges, never rebases |
| `git.branches` | `GET /api/git/branches` | `{ current, branches: [Branch] }` |
| `git.checkout` | `POST /api/git/checkout` `{ branch, create? }` | `Status`. `create` starts a new branch from the current one. |
| `git.log` | `GET /api/git/log?limit=` | `{ commits: [Commit] }`, newest first, at most 200 |

- `Status`: `repo` (repository folder name), `branch` (null when detached), `head` (short hash, null
  before the first commit), `upstream` (e.g. `"origin/main"` or null), `ahead`, `behind` (without an
  upstream, `ahead` counts commits on no remote), `remote` (null without one), `default` (the branch
  is the remote's default), `files: [Change]`.
- `Change`: `path`, `from?` (the old path of a rename), `staged` and `unstaged`, each one of
  `added`, `modified`, `deleted`, `renamed`, `untracked`, `conflicted`, or null.
- `Diff`: `path`, `staged`, `binary`, `added`, `removed`, `truncated`, `hunks: [{ header, lines: [{ kind, old, new, text }] }]`
  where `kind` is `" "`, `"+"` or `"-"`, and `old` / `new` are line numbers or null.
- `Commit`: `hash`, `short`, `subject`, `author`, `mine` (author email is the PC's `user.email`),
  `date` (ISO 8601), `pushed` (on a remote already).
- `Branch`: `name`, `current`, `remote` (only on the remote, e.g. `"origin/dev"`), `upstream`, `ahead`, `behind`, `date` of its last commit.
- Push's `target` is e.g. `"origin/main"`, `commits` how many it sent, `head` the newest `Commit`,
  `url` a web link to it on GitHub, GitLab or Bitbucket, or null. Pull's `commits` is how many arrived.

Git error codes, all with status 409 unless noted:

| code | when |
|---|---|
| `not_a_repo` | the project isn't in a git repository |
| `no_git` | git isn't installed on the PC (422) |
| `nothing_to_commit` | commit with nothing staged |
| `no_remote` | push or pull without a remote |
| `rejected` | the remote has commits this branch doesn't: pull first |
| `auth` | git couldn't sign in to the remote; fix it on the PC |
| `merge_conflict` | pull stopped with conflicts; `Status` lists them as `conflicted` |
| `timeout` | git took too long (504); a push or pull may still have reached the remote |

Other git failures (e.g. local changes a checkout would overwrite) are `conflict` with git's own message.

### Run history
The agent remembers the last 50 runs until it restarts.

| Name | Request | Reply |
|---|---|---|
| `run.history` | `GET /api/run/runs` | `{ runs: [Run] }`, newest first |
| `run.get` | `GET /api/run/runs/{id}` | `Run` with `output` and `at`: the output so far (the last 100,000 characters) and how many characters came before it |

- `Run`: `id`, `kind`, `command`, `cwd`, `state` (`waiting` for approval, `running` or `done`),
  `started` (ISO 8601, when it was asked for), `duration` (seconds, null while it runs), and once it is
  `done`, `reason` and `code` as in `run.exit`.

A phone that reconnects during a run gets the output so far from `run.get` and then keeps the
`run.output` chunks whose `at` is past what it has. A phone on a link too slow for the output
misses chunks instead of falling ever further behind: `at` then skips ahead of what it has, and it
fetches the rest the same way.

### Syntax check
The phone asks the PC about the code it is editing, while it is typed, to show problems on their
lines. The PC's own compilers and interpreters check it; none of them builds, runs or writes into
the project.

| Name | Request | Reply |
|---|---|---|
| `check` | `POST /api/check` `{ path, text }` | `{ checker, diagnostics: [Diagnostic] }` |

- `path` is the project-relative file. Its extension picks the checker (below); for C, C++ and Rust
  its folder is where `#include "…"` and `mod …;` look. The file doesn't have to be saved, or exist yet.
- `text` is what the editor shows, checked instead of the file on disk, which may be a keystroke
  behind. At most 1 MB.
- `checker` is the program that checked it, the first one installed:

  | Files | `checker` | What it finds |
  |---|---|---|
  | `.c` | `gcc`, `clang`, `cc` | errors and `-Wall` warnings (`-fsyntax-only`) |
  | `.cpp` `.cc` `.cxx` `.c++` | `g++`, `clang++`, `c++` | the same |
  | `.py` `.pyw` | `python` | syntax errors, SyntaxWarnings (`compile()`) |
  | `.js` `.mjs` `.cjs` | `node` | the first syntax error (`node --check`) |
  | `.ts` `.tsx` `.mts` `.cts` | `tsc` | syntax and type errors; the project's `node_modules/.bin/tsc` first |
  | `.java` | `javac` | errors and `-Xlint:all` warnings |
  | `.go` | `gofmt` | syntax errors (`gofmt -e`) |
  | `.rs` | `rustc` | errors and warnings (`--emit=metadata`) |
  | `.rb` | `ruby` | syntax errors and warnings (`ruby -wc`) |
  | `.php` | `php` | the first syntax error (`php -l`) |
  | `.lua` | `luac`, `luac54`, `luac5.4` | the first syntax error (`luac -p`) |
  | `.sh` `.bash` | `bash` | the first syntax error (`bash -n`) |
  | `.ps1` `.psm1` | `pwsh`, `powershell` | syntax errors (PowerShell's parser) |

  TypeScript is checked on its own: the modules it imports and type packages like `@types/node`
  aren't read, and not finding them isn't reported. Perl isn't checked: `perl -c` runs code.
- `Diagnostic`: `line` and `column` (1-based; `column` is 1 when the checker names none), `severity`
  (`error`, `warning` or `info` for a note) and `message`. At most 100, only about this file: a
  problem inside an included header or another module isn't listed.
- In practice mode the text is checked on its own, as Run file runs it: `#include "helper.h"` is
  reported as not found, and Java doesn't see the classes next to it.

Errors: 422 `unsupported` for any other file type, 404 `not_found` when the checker isn't installed,
400 `invalid` for a path outside the project or a text over 1 MB, 504 `timeout` when the check takes
over 10 seconds.
