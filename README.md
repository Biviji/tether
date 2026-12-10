<div align="center">

# Tether

**Your PC's code, in your pocket.**

Tether turns an iPhone into a real remote for the project on your PC. You can edit files, see
what changed, commit and push, and run the code or its tests. Everything happens on the PC
itself, in the same folder PyCharm has open, so nothing has to be synced, cloned or uploaded
anywhere.

[![Backend tests](https://github.com/Biviji/tether/actions/workflows/backend-tests.yml/badge.svg)](https://github.com/Biviji/tether/actions/workflows/backend-tests.yml)
[![Web app](https://github.com/Biviji/tether/actions/workflows/web.yml/badge.svg)](https://github.com/Biviji/tether/actions/workflows/web.yml)
![Python](https://img.shields.io/badge/Python-3.10%E2%80%933.13-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![CodeMirror](https://img.shields.io/badge/CodeMirror-6-D30707)
![Tests](https://img.shields.io/badge/tests-559-success)

**[Features](#3-features)** · **[Architecture](#5-system-architecture)** · **[Sync and merging](#6-live-sync-and-merging)** · **[Security](#8-security-model)** · **[Run it](#13-run-it)**

<table>
  <tr>
    <td><img src="docs/images/editor.png" alt="Editing cart.py with Tether's code keyboard" width="200" /></td>
    <td><img src="docs/images/git.png" alt="Git tab: changed files, commit message, push and pull" width="200" /></td>
    <td><img src="docs/images/diff.png" alt="Diff of cart.py, unified view" width="200" /></td>
    <td><img src="docs/images/run.png" alt="Run tab: unit tests running on the PC, output streamed live" width="200" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Edit with a keyboard made for code</sub></td>
    <td align="center"><sub>Stage, commit, push</sub></td>
    <td align="center"><sub>Review the diff</sub></td>
    <td align="center"><sub>Run tests on the PC</sub></td>
  </tr>
</table>

</div>

---

## Contents

1. [The problem](#1-the-problem)
2. [What Tether does](#2-what-tether-does)
3. [Features](#3-features)
4. [How it fits together](#4-how-it-fits-together)
5. [System architecture](#5-system-architecture)
6. [Live sync and merging](#6-live-sync-and-merging)
7. [Running code safely](#7-running-code-safely)
8. [Security model](#8-security-model)
9. [The protocol](#9-the-protocol)
10. [Testing and quality](#10-testing-and-quality)
11. [Code structure](#11-code-structure)
12. [Tech stack](#12-tech-stack)
13. [Run it](#13-run-it)
14. [Architecture decisions](#14-architecture-decisions)
15. [Known limitations and roadmap](#15-known-limitations-and-roadmap)

---

## 1. The problem

Plenty of small coding jobs come up away from the desk: fixing a typo someone pointed out,
finishing a LeetCode solution on the train, committing what you did before you left, or checking
whether the tests pass. The code for all of that is on your PC, and the phone options are poor:

- **Cloud IDEs and GitHub's web editor** work on a copy of the code, not on your PC. Your local
  setup, uncommitted work, virtualenv and test data aren't there.
- **Remote desktop apps** squeeze a 27-inch IDE onto a 6-inch screen. The keyboard covers half of
  it, and every bracket is three taps away.
- **SSH and terminal apps** give you a shell but no editor that is pleasant on glass, and no way
  to see a diff or stage a file without typing git commands by hand.

None of them treats the phone as a phone. Tether is built for the small screen first, and it works
directly on the real project folder on the PC.

## 2. What Tether does

```mermaid
flowchart LR
  you(["You, away from the desk"]) --> Q1["Fix this line<br/>before I forget"]
  you --> Q2["Commit and push<br/>what I did today"]
  you --> Q3["Do the tests<br/>still pass?"]
  Q1 --> T{{"Tether on the phone"}}
  Q2 --> T
  Q3 --> T
  T -- "Wi-Fi · WebSocket + HTTP" --> A["Tether agent<br/>on your PC"]
  A --> F["The real project folder<br/>(the one PyCharm has open)"]
  A --> G["Your git, your credentials"]
  A --> R["Your interpreter, your .venv"]
```

You start a small **agent** on the PC and point it at a project. It prints a link and a QR code.
Scan it with the iPhone, add the page to the home screen, and from then on Tether opens like an app.

- **Edit** with a code editor and a keyboard built for code. Each keystroke reaches the file on the
  PC within a fraction of a second, and PyCharm reloads it.
- **Edit on both sides at once.** Changes made in PyCharm flow back to the phone, and when both
  sides change the file at the same time, the agent **merges** the edits line by line instead of
  letting one overwrite the other.
- **Use git** with the PC's own `git` and credentials: status, diff, stage, commit, push, pull,
  branches and history.
- **Run** the open file, the tests or a command on the PC, and watch the output stream to the
  phone. Anything outside a short list of known-safe commands has to be **approved at the PC**.

## 3. Features

### 3.1 An editor that works on a phone
- **CodeMirror 6** with syntax highlighting for Python, JavaScript, TypeScript, Java, Go, JSON and
  Markdown.
- **Tether's own keyboard** instead of the iPhone's. The code layout puts `( ) [ ] { } " ' : = . ,`
  and `_` one tap away, with arrows, Tab and Shift-Tab, and a letters layout with a long-press for
  digits and symbols.
- **Smart editing.** Enter keeps the indent and opens a block after `:` or `{`. Backspace removes a
  whole indent level. Brackets and quotes close themselves. **Dup** duplicates the line, and
  dragging the space bar moves the cursor.
- **Suggestions from the file.** Names already used in the file are suggested as you type, best
  match first. The strip only appears while there is something to suggest.
- **Tabs, a drawer and search.** Open files stay as tabs that you close with a cross. The project
  tree slides over the editor without leaving it, and search finds files by name.
- **File management.** Create (pick the file type), new folder, rename or move, copy path and delete.

### 3.2 Git from the phone
- **Changes** list with one tap to stage or unstage. The tick shows at once and the request goes to
  the PC behind it, so quick taps on several files never wait on each other.
- **Diffs** in unified or split view, with jumps between changes.
- **Commit, push and pull.** It asks before pushing, which you can turn off per repository. It
  shows how many commits are ahead or behind and links to the pushed commit on GitHub, GitLab or
  Bitbucket.
- **Branches and history**: switch or create a branch, and browse the log with your own commits
  marked.
- Clear errors for the cases that matter: *nothing to commit*, *pull first*, *sign in on the PC*,
  *merge conflict*.

### 3.3 Run code on the PC
- **Run file** runs the open file: Python (with the project's `.venv` when there is one),
  JavaScript and TypeScript, Java, Go, C#, Ruby, PHP, Perl, Lua, R, Julia, Dart, Swift, bash and
  PowerShell. C, C++ and Rust are compiled first, into a folder outside the project.
- **Tests** runs `python -m pytest -q`, or `cargo test`, `go test`, `mvn test`, `gradle test`,
  `dotnet test` or `npm test`, whichever fits the project.
- **A command line** for anything else, such as `python -m unittest -v`.
- Output streams live into a terminal view (xterm.js), with exit code and duration. A failed run
  has **Copy error** and **Run again**, and **History** keeps past runs.
- A run belongs to the PC, not to the connection, so it keeps going if the phone locks or drops off
  the Wi-Fi, and the output is there when you come back.

### 3.4 Feels like an app
- **Installs to the home screen** and opens full screen. The app walks you through Add to Home
  Screen the first time.
- **Motion.** Views slide in from the side of the tab you came from, the tab highlight glides,
  sheets and screens animate out as well as in, and buttons give under the finger. All of it is
  turned off when iOS has *Reduce Motion* on.
- **Connection states.** It shows when the PC is connecting, offline or unreachable, and edits made
  while offline are kept and sent when the PC is back.

## 4. How it fits together

```
 iPhone (Safari, home-screen app)                         Your PC
┌────────────────────────────────┐                ┌──────────────────────────────────┐
│ apps/web                       │  WebSocket     │ apps/desktop-agent               │
│ Next.js static export          │  live edits,   │ Python · FastAPI                 │
│ editor · git · run · files     │◀── runs ──────▶│ files · sync/merge · git · runs  │
│ keeps no data of its own       │  HTTP          │ the only thing that touches disk │
└────────────────────────────────┘  git, files    └──────────┬───────────────────────┘
                                                             │ reads / writes
                                         ┌───────────────────▼───────────────────┐
                                         │ your project folder ◀── PyCharm       │
                                         │ git · .venv · tests                   │
                                         └───────────────────────────────────────┘
```

**There is no PyCharm plugin and no App Store app.** PyCharm already watches the project folder
and reloads files that change on disk, so the agent simply edits those files. The phone app is a
static web app that **the agent itself serves**, so one process on the PC is the whole product.

## 5. System architecture

```mermaid
flowchart LR
  subgraph PHONE["iPhone · Safari / home-screen app"]
    direction TB
    ui["Screens<br/>Editor · Files · Git · Run"]
    stores["Feature stores<br/>sync · tabs · explorer · git · run"]
    core["core/<br/>socket (reconnect) · api · token"]
    ui --> stores --> core
  end

  subgraph PC["Your PC · desktop agent (Python, FastAPI)"]
    direction TB
    api["api/<br/>WebSocket /ws · HTTP /api/*<br/>schemas · token check"]
    mods["modules/<br/>files · sync + merge · git · terminal · auth"]
    infra["infrastructure/<br/>filesystem + path validator · watcher<br/>git CLI · process runner · transport"]
    static["Static file server<br/>apps/web/out"]
    api --> mods --> infra
  end

  disk[("Project folder")]
  git["git<br/>(your credentials)"]
  proc["python · node · pytest<br/>(your .venv)"]
  ide["PyCharm"]

  core -- "WebSocket: open · write · ack · external · run.*" --> api
  core -- "HTTP: /api/files · /api/git/* · /api/run/*" --> api
  PHONE -. "loads the app from" .-> static
  infra --> disk
  infra --> git
  infra --> proc
  ide <--> disk
```

- **One owner of the files.** Only the agent reads or writes the disk. The phone keeps no data of
  its own beyond the token, the open tabs and unsent edits.
- **Two channels, each for what it's good at.** Live editing and run output use **one WebSocket**,
  where order matters and the server pushes. Git and file listings use **plain HTTP requests**,
  which answer once, may take seconds (a push) and run beside editing, never in front of it.
- **Layered on both sides.** The agent follows `api → modules → infrastructure → core`, and the
  phone follows `app → features → core / components / design`. Imports only point one way (see
  [§11](#11-code-structure)).

## 6. Live sync and merging

### 6.1 One edit, end to end

```mermaid
sequenceDiagram
  autonumber
  participant P as Phone (sync store)
  participant A as Agent (SyncSession)
  participant D as Project folder
  participant I as PyCharm
  P->>A: open { path }
  A->>D: read file
  A-->>P: opened { content, base: v1 }
  Note over P: you type, debounced 150 ms
  P->>A: write { content, seq: 7, base: v1, saved: v1 }
  A->>D: disk is still v1 → write as is
  A-->>P: ack { seq: 7, base: v2 }
  D-->>I: file changed → reload
  Note over I,D: you type in PyCharm and save
  D-->>A: watcher: file changed
  A-->>P: external { content, base: v3 }
```

- Writes send the **full file** and carry an increasing `seq`, so an older write that arrives late
  is ignored. This is simple and safe for source files (the limit is 1 MB).
- The agent handles messages **strictly in order** on one socket, which is what makes renaming or
  deleting the open file safe. The phone sends its pending write first and then the rename, and
  holds new writes until `renamed` arrives.
- **Line endings are kept.** A CRLF file stays CRLF on disk, and the phone always sees LF.

### 6.2 When both sides edit at once

Every text the agent sends gets a version label, `base`. When a `write` arrives and the disk is no
longer the version the phone last saw, the agent does a **three-way merge, line by line**:

```mermaid
flowchart LR
  B["Common ancestor<br/>(the version labelled base,<br/>or this phone's previous write)"]
  PH["Phone's text"]
  PCt["Text on disk<br/>(PyCharm's save)"]
  B --> M{{"three-way merge"}}
  PH --> M
  PCt --> M
  M --> O1["Lines only one side changed:<br/>taken from that side"]
  M --> O2["Lines both changed:<br/>both kept, between markers"]
  O1 --> W["written to disk<br/>+ merged ack to the phone"]
  O2 --> W
```

```
<<<<<<< phone
the phone's lines
=======
the PC's lines
>>>>>>> PC
```

- When the phone kept typing past a merge, it ignores the merged text, and its next write is merged
  again **from the original inputs**, so conflict markers never pile up.
- A lost `ack` or a reconnect is safe, because the ancestor is this client's own previous write when
  it has the same base.
- If the agent restarted and no longer knows the ancestor, it keeps every line from both sides
  and marks the ones that differ. **No edit is ever silently dropped.**
- Conflicts show up in the editor with a screen to resolve them.

## 7. Running code safely

A phone that can run commands on your PC is powerful, and the agent treats every run as something
to check first.

```mermaid
flowchart LR
  R["run.start<br/>file · tests · command"] --> C{"Rules for<br/>this folder"}
  C -->|"known safe:<br/>python file.py · pytest<br/>unittest · npm test …"| S["starts at once"]
  C -->|"blocked:<br/>rm -rf · format · shutdown"| X["never starts"]
  C -->|"anything else"| Q["asks at the PC<br/>allow once · always · deny"]
  Q -->|"allowed"| S
  Q -->|"denied / 2 min, no answer"| X
  S --> O["run.output streamed<br/>to every phone"] --> E["exactly one run.exit<br/>exited · stopped · timeout · denied · blocked · failed"]
```

- **No shell.** A command line is split into arguments and started directly, so `|`, `>`, `&&` and
  `*` are passed to the program as text and can't chain anything.
- **Approval happens at the PC**, in the agent's own terminal, never on the phone. Approving
  "always" only covers that command in that project.
- **Limits.** One run at a time, a 30-minute time limit, and **Stop** ends the program along with
  everything it started. The working folder must be inside the project and outside `.git`.

## 8. Security model

| Threat | Protection |
|---|---|
| Someone else on the Wi-Fi opens the editor | Every API call and the WebSocket need the random token from the pairing link (~144 bits), compared in constant time. A wrong token gets a plain 403 before the WebSocket handshake completes. |
| An old link keeps working | `--new-token` rotates the token, and every saved link and icon stops working at once. |
| The phone reads or writes outside the project | Every path is resolved (symlinks included) and must stay inside the project root. |
| The phone edits `.git`, `.venv`, `node_modules`… | Those folders are hidden and refused for every operation. |
| A huge or binary file crashes the phone | Files over 1 MB, with NUL bytes or not UTF-8 are refused. |
| A malformed message breaks the agent | Every message is schema-validated. A bad one gets an `error` reply and the connection stays up. |
| A phone runs something harmful | No shell, a block list, and approval at the PC for anything unknown ([§7](#7-running-code-safely)). |

**Honest limits.** Traffic is plain HTTP on the local network, and one token gives full access to
the project, so don't run the agent on networks you don't trust. Encrypted remote access (Tailscale,
HTTPS) and per-phone tokens that can be revoked are the next phase. Details:
[docs/security/SECURITY.md](docs/security/SECURITY.md).

## 9. The protocol

The phone and the agent only agree through [`packages/protocol/`](packages/protocol), written three
ways: [`PROTOCOL.md`](packages/protocol/PROTOCOL.md) for people, `events.schema.json` (JSON
Schema) for every WebSocket message, and `openapi.yaml` for the HTTP endpoints. Every change to
the contract is written there first and then implemented on both sides.

| Channel | Messages |
|---|---|
| WebSocket `/ws` (phone → PC) | `open` · `write` · `close` · `rename` · `delete` · `ping` · `run.start` · `run.stop` |
| WebSocket `/ws` (PC → phone) | `hello` (always first) · `opened` · `ack` · `external` · `renamed` · `deleted` · `error` · `run.approval` · `run.start` · `run.output` · `run.exit` |
| HTTP `/api/files` | the project tree |
| HTTP `/api/git/*` | `status` · `diff` · `stage` · `commit` · `push` · `pull` · `branches` · `checkout` · `log` |
| HTTP `/api/run/*` | run history |

The protocol is **versioned** (`hello` carries it, currently 0.5). A minor version only adds
optional fields or new message types, so an older phone keeps working with a newer agent. Errors
always carry a stable `code` for programs and a `message` for people.

## 10. Testing and quality

| | |
|---|---|
| **Agent** | **170 tests** (unit, integration and API) run in CI on **Windows and Ubuntu** with Python **3.10 and 3.13**. Windows is in the matrix on purpose, for its case-insensitive paths and CRLF line endings. |
| **Phone app** | **389 tests** (Vitest + React Testing Library in jsdom) covering stores, the merge-aware sync store, keyboard and editing commands, suggestions, git and run flows, and screen behaviour. |
| **Checks on every push** | ESLint, TypeScript `--noEmit`, the static export build, and a check that it is a single page the agent can serve. |
| **Real-world checks** | Each step is also driven in headless Edge at iPhone size against a throwaway agent and project, which is where the screenshots above come from. |

The parts most likely to break get the most tests: path validation (escapes, symlinks, ignored
folders), merging (both sides, lost acks, restarts), message ordering around rename and delete,
command rules and approvals, and git error mapping.

## 11. Code structure

```
tether/
├── apps/
│   ├── desktop-agent/            Python · FastAPI: the server on your PC
│   │   ├── src/
│   │   │   ├── main.py             composition root + CLI
│   │   │   ├── config.py           settings: defaults → env vars → CLI flags
│   │   │   ├── api/                HTTP + WebSocket: routers, schemas, dependencies
│   │   │   ├── modules/            the rules: files · sync (+ merge) · git · terminal · auth · connections
│   │   │   ├── infrastructure/     adapters: filesystem · watcher · git CLI · process runner · transport
│   │   │   └── core/               errors · security · logging
│   │   └── tests/                  unit · integration · api
│   └── web/                      Next.js · React · TypeScript: the phone app (static export)
│       ├── src/
│       │   ├── app/                the page, app shell and cross-feature flows (session)
│       │   ├── features/           connection · explorer · editor · search · git · run · install
│       │   ├── components/         shared UI: Dialog, Drawer, Presence, Toast, buttons, cards…
│       │   ├── core/               socket · api · token · tiny stores · paths · viewport
│       │   └── design/             tokens.css (every colour, size, timing), icons, fonts
│       └── tests/                  Vitest + React Testing Library
├── packages/protocol/            the phone ↔ agent contract
├── docs/                         architecture, ADRs, API, security, development
├── scripts/                      setup · dev · update (.ps1 for Windows, .sh for macOS / Linux)
└── .github/workflows/            agent tests · phone app checks
```

```mermaid
flowchart LR
  subgraph WEB["apps/web/src"]
    direction TB
    wa["app/ — page, shell, session<br/>(flows across features)"] --> wf["features/ — editor · explorer · git · run …<br/>store.ts · api.ts · screens/ · components/"]
    wf --> wc["core/ · components/ · design/"]
  end
  subgraph AGENT["apps/desktop-agent/src"]
    direction TB
    aa["api/ — HTTP + WebSocket only"] --> am["modules/ — the rules,<br/>no idea who called them"]
    am --> ai["infrastructure/ — disk, git, processes"]
    ai --> ac["core/ — errors, security, logging"]
  end
  wc -- "packages/protocol" --> aa
```

**Rules that keep it maintainable.**
- *Agent:* each layer imports only the layers below it. `modules` never imports `api`, so the same
  rules apply over WebSocket, HTTP or in a test. `infrastructure` never imports `modules`, so
  adapters can be swapped (polling → OS file events, LAN → Tailscale) without touching business
  logic. `main.py` is the only place that picks implementations.
- *Phone:* features don't import each other, and flows that span features live in the session.
  Stores hold state and never touch the DOM, and screens never call the network. Every colour,
  size and animation timing comes from `design/tokens.css`.

More detail: [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) and
[COMPONENTS.md](docs/architecture/COMPONENTS.md).

## 12. Tech stack

| Layer | Technology |
|---|---|
| Phone app | Next.js 16 (static export), React 19, TypeScript, CSS Modules with design tokens |
| Editor | CodeMirror 6, custom on-screen keyboard; xterm.js for run output |
| Agent | Python 3.10+, FastAPI, Uvicorn, WebSockets, `qrcode` |
| Integration | the PC's own `git` CLI and interpreters, run as subprocesses without a shell |
| Contract | Markdown spec + JSON Schema + OpenAPI in `packages/protocol` |
| Quality | unittest / pytest, Vitest, React Testing Library, ESLint, TypeScript, GitHub Actions (Windows + Linux) |

## 13. Run it

Needs **Python 3.10+** and **Node.js 24+** (the phone app is built once on your PC).

```powershell
git clone https://github.com/Biviji/tether.git
cd tether
.\scripts\dev.ps1 -Project "C:\path\to\project"   # Windows
./scripts/dev.sh ~/path/to/project                  # macOS and Linux
```

1. The terminal prints a link and a QR code. Scan it with the iPhone camera (phone and PC on the
   same Wi-Fi).
2. In Safari tap **Share → Add to Home Screen → Add**. From then on Tether opens from its icon,
   full screen.
3. Keep the agent's terminal open, because that's where it asks you to approve runs.

`dev.ps1` runs first-time setup if needed and updates Tether from GitHub on every start, so every
computer gets new features without reinstalling. It only fast-forwards `main` when there are no
local changes, and warns and starts the version you have otherwise. Options: `-NoUpdate`, `--port`,
`--new-token`. All of them are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

**Tests**

```powershell
cd apps/desktop-agent; ..\..\.venv\Scripts\python -m unittest discover -s tests -t .
cd apps/web; npm run lint; npm run typecheck; npm test; npm run build
```

**If it doesn't connect**
- **Windows Firewall:** allow Python on *Private* networks when it asks on the first run.
- **Campus or hotel Wi-Fi** often blocks device-to-device traffic. Put the PC on the phone's hotspot.
- **PyCharm shows the change late:** enable *Settings → Appearance & Behavior → System Settings →
  Synchronize external changes…*

## 14. Architecture decisions

| # | Decision | Instead of | Main reason |
|---|---|---|---|
| 1 | Edit the files on disk; PyCharm reloads them | a PyCharm plugin | works with any editor, nothing to install in the IDE |
| 2 | A web app the agent serves, added to the home screen | a native iOS app | no App Store, no Mac needed to build, updates with the agent |
| 3 | Next.js **static export**, client components only | a server-rendered app | the agent serves plain files; no Node.js server at runtime |
| 4 | Own on-screen keyboard (`inputmode="none"`) | the iPhone keyboard | code symbols one tap away, smart Enter / Backspace, cursor drag |
| 5 | Full-file writes + `seq` + three-way line merge | operational transforms / CRDTs | source files are small; simple to reason about and to test |
| 6 | WebSocket for edits and runs, HTTP for git and files | everything over one channel | ordered push where it matters, plain request/response elsewhere |
| 7 | The protocol written down before code | types shared by convention | the agent can be rewritten (Go, later) against the same contract |
| 8 | Keep the Python agent until the installable product | rewrite in Go now | it works and is tested; the protocol makes swapping it cheap ([ADR 0003](docs/adr/0003-keep-python-agent-until-installable-product.md)) |
| 9 | Runs without a shell, approved at the PC | trusting the phone | a stolen link must not mean arbitrary commands on your PC |

Written out with context and trade-offs in [docs/adr/](docs/adr).

## 15. Known limitations and roadmap

**Limitations today**
- The phone and the PC must be on the **same network**, and traffic is plain HTTP.
- **One token** for everything; there are no per-device tokens yet.
- One project per agent, and one run at a time.
- Search finds files by name; searching inside files comes later.
- iPhone first: it works in other mobile browsers, but it is designed and tested for iOS Safari.

**Roadmap**

| Version | | |
|---|---|---|
| v0.1 – v0.2 | ✓ | Editor, tabs, drawer, search, install to the home screen, two-way merge |
| v0.3 | ✓ | Git: status, diff, stage, commit, push, pull, branches, history |
| v0.4 | ✓ | Run files, tests and commands; live output; approvals on the PC |
| v0.5 | next | Reach the PC from anywhere with **Tailscale** and HTTPS; per-phone tokens that can be revoked; limits on token guesses |
| v1.0 | | Accounts, a Spring Boot API and relay, **end-to-end encryption** (libsodium) between phone and PC |
| later | | An installable agent in Go with a tray app and signed installers; a website and public release |
