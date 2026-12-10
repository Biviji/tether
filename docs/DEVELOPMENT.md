# Development

## First-time setup

```powershell
.\scripts\setup.ps1          # Windows (PowerShell): creates .venv at the repo root, installs the agent's dependencies
```

```bash
./scripts/setup.sh           # macOS and Linux (also works in Git Bash on Windows)
```

Or by hand:

```powershell
python -m venv .venv
.venv\Scripts\pip install -r apps\desktop-agent\requirements.txt
```

The phone app (`apps/web`, Next.js + TypeScript) needs Node 24+ and is built once to
`apps/web/out`, which the agent serves. The setup scripts build it when Node.js is
installed, and `dev.ps1` / `dev.sh` build it before starting if it's missing. By hand:

```powershell
cd apps\web
npm ci
npm run build     # writes the static export to apps/web/out
npm run dev       # or: live-reloading dev server on http://localhost:3000 (no agent connection yet)
```

## Run

```powershell
.\scripts\dev.ps1                          # serves this repo itself, port 8765
.\scripts\dev.ps1 -Project D:\code\myproj  # serves another project
.\scripts\dev.ps1 -NoUpdate                # don't check GitHub first
.\scripts\dev.ps1 -Project D:\leetcode -Practice   # practice mode, see below
```

```bash
./scripts/dev.sh                           # macOS and Linux: same options as dev.ps1
./scripts/dev.sh ~/code/myproj --port 9000
./scripts/dev.sh --no-update --new-token
```

**Practice mode** (`-Practice`, `--practice` or `TETHER_PRACTICE=1`) is for exercises:

- Run file copies the open file alone into an empty folder outside the project and runs it
  there, so it can't import, include or build the project's other files.
- Tests and typed commands are refused.
- A run stops after 10 seconds.

It isn't a sandbox: the file still runs as you and can read any path it names. What it prevents
is a run reaching into the rest of the project.

Before starting, `dev.ps1` runs `update.ps1` (`dev.sh` runs `update.sh`): if the repo is on `main` with no uncommitted
changes and GitHub has newer commits, it fast-forwards, reinstalls dependencies when
`requirements.txt` changed, rebuilds `apps/web` when it changed (if it was built before),
and restarts itself if `dev.ps1` was updated. On a feature
branch or with local edits it does nothing, so it never touches work in progress.
Only what's pushed to `main` reaches other computers.

Or by hand, from `apps/desktop-agent`:

```powershell
..\..\.venv\Scripts\python src\main.py D:\code\myproj
```

Open the printed link on your phone, or on the PC as `http://localhost:8765/?t=<token>`.
In Chrome/Edge, press F12 then Ctrl+Shift+M for a phone-sized view.
Legacy frontend edits show up on reload; `apps/web` edits need `npm run build` (the agent
serves the new build on the next reload); the agent needs a restart after Python edits.

Settings can also come from environment variables: `TETHER_PORT`, `TETHER_HOST`,
`TETHER_TOKEN_FILE`, `TETHER_WEB_DIR` (see `apps/desktop-agent/src/config.py`).

## Test

```powershell
# Agent: from apps/desktop-agent
..\..\.venv\Scripts\python -m unittest discover -s tests -t .     # or: pytest

# Phone app: from apps/web
npm run lint       # ESLint
npm run typecheck  # TypeScript
npm test           # Vitest + React Testing Library
npm run build      # static export
```

| Folder | What it tests |
|---|---|
| `desktop-agent/tests/unit` | one class at a time, real temp folders |
| `desktop-agent/tests/integration` | sync session + file service + disk, no network |
| `desktop-agent/tests/api` | the real app on a free port, over HTTP and WebSocket |
| `web/tests` | components, stores, editing commands and core plumbing of the phone app, in jsdom |

CI runs both on every push and pull request (`.github/workflows/`).

## Conventions

- **Where code goes:** see `docs/architecture/ARCHITECTURE.md` (layers and rules)
  and `COMPONENTS.md` (file by file).
- **Protocol changes** start in `packages/protocol/`, then the agent's
  `api/schemas` + `modules/sync/events.py`, then the phone. Bump the protocol
  version (`PROTOCOL_VERSION` in `modules/sync/events.py`) and add a row to the
  Versions table in `PROTOCOL.md`.
- **Errors** the user should see are `AppError` subclasses with a clear message.
- **CSS (apps/web):** one CSS Module per component, every colour, size, radius and
  texture from `src/design/tokens.css`. Match the design boards' HTML/CSS, don't guess.
  Features don't import each other; flows across features live in `src/app/`.
- **Commits:** one idea per commit, `type(scope): summary`
  (`feat`, `fix`, `refactor`, `docs`, `test`, `ci`), body explains why.
- **Decisions** that shape the structure get a numbered ADR in `docs/adr/`.
- **Branches:** `main` always works. Build on `feat/<phase>-<topic>` and merge when the step is done.
