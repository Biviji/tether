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

The frontend needs nothing: it's plain ES modules served by the agent. Node 20+ is
only needed to run the frontend checks.

## Run

```powershell
.\scripts\dev.ps1                          # serves this repo itself, port 8765
.\scripts\dev.ps1 -Project D:\code\myproj  # serves another project
.\scripts\dev.ps1 -NoUpdate                # don't check GitHub first
```

```bash
./scripts/dev.sh                           # macOS and Linux: same options as dev.ps1
./scripts/dev.sh ~/code/myproj --port 9000
./scripts/dev.sh --no-update --new-token
```

Before starting, `dev.ps1` runs `update.ps1` (`dev.sh` runs `update.sh`): if the repo is on `main` with no uncommitted
changes and GitHub has newer commits, it fast-forwards, reinstalls dependencies when
`requirements.txt` changed, and restarts itself if `dev.ps1` was updated. On a feature
branch or with local edits it does nothing, so it never touches work in progress.
Only what's pushed to `main` reaches other computers.

Or by hand, from `apps/desktop-agent`:

```powershell
..\..\.venv\Scripts\python src\main.py D:\code\myproj
```

Open the printed link on your phone, or on the PC as `http://localhost:8765/?t=<token>`.
In Chrome/Edge, press F12 then Ctrl+Shift+M for a phone-sized view.
Frontend edits show up on reload; the agent needs a restart after Python edits.

Settings can also come from environment variables: `TETHER_PORT`, `TETHER_HOST`,
`TETHER_TOKEN_FILE`, `TETHER_WEB_DIR` (see `apps/desktop-agent/src/config.py`).

## Test

```powershell
# Agent: from apps/desktop-agent
..\..\.venv\Scripts\python -m unittest discover -s tests -t .     # or: pytest

# Frontend: from apps/mobile-web (needs Node 20+)
npm test          # unit tests (node:test)
npm run check     # syntax, imports and stylesheet checks
```

| Folder | What it tests |
|---|---|
| `desktop-agent/tests/unit` | one class at a time, real temp folders |
| `desktop-agent/tests/integration` | sync session + file service + disk, no network |
| `desktop-agent/tests/api` | the real app on a free port, over HTTP and WebSocket |
| `mobile-web/tests` | pure frontend helpers, and the module/stylesheet checks |

CI runs both on every push and pull request (`.github/workflows/`).

## Conventions

- **Where code goes:** see `docs/architecture/ARCHITECTURE.md` (layers and rules)
  and `COMPONENTS.md` (file by file).
- **Protocol changes** start in `packages/protocol/`, then the agent's
  `api/schemas` + `modules/sync/events.py`, then the phone. Bump the protocol
  version (`PROTOCOL_VERSION` in `modules/sync/events.py`) and add a row to the
  Versions table in `PROTOCOL.md`.
- **Errors** the user should see are `AppError` subclasses with a clear message.
- **CSS:** BEM class names (`block__element--modifier`), values only from
  `styles/variables.css`, one CSS file per component, listed in `styles/index.css`.
- **Commits:** one idea per commit, `type(scope): summary`
  (`feat`, `fix`, `refactor`, `docs`, `test`, `ci`), body explains why.
- **Decisions** that shape the structure get a numbered ADR in `docs/adr/`.
- **Branches:** `main` always works. Build on `feat/<phase>-<topic>` and merge when the step is done.
