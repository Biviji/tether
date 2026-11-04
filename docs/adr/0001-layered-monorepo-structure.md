# ADR 0001: Layered monorepo structure

- **Status:** accepted
- **Date:** 2026-11-04

## Context

v0.1 was one Python file (`agent.py`) and one HTML file. That was right for a
proof of concept, but the roadmap adds git, a terminal, a relay transport,
persistence and possibly a React frontend. In a single file each of those would
grow into everything else.

## Decision

1. **One repository, three parts:** `apps/desktop-agent`, `apps/mobile-web` and
   `packages/protocol`. They version together because the protocol ties them together.
2. **The agent is layered:** `api → modules → infrastructure → core`, each importing
   only the layers below it. `main.py` is the single composition root.
3. **The frontend is organised by feature** (`app`, `features`, `shared`, `services`,
   `styles`), still as plain ES modules with no build step.
4. **The protocol is written down** as prose (`PROTOCOL.md`), JSON Schema
   (`events.schema.json`) and OpenAPI (`openapi.yaml`).
5. **Folders are created when they get code.** Planned features have a reserved
   place in `docs/architecture/ARCHITECTURE.md`, not empty files.

## Consequences

- New features have an obvious home and can be tested on their own, without a server.
- Swapping an adapter (polling → OS events, LAN → relay) touches one file plus `main.py`.
- More files and more imports than before; `COMPONENTS.md` maps them.
- No build step means no TypeScript yet. Moving to React + TypeScript later is a
  rewrite of `apps/mobile-web/src` with the same folder layout, and needs a new ADR.
- The agent's top-level packages (`api`, `modules`, ...) are importable because
  `src/` is on the path: `python src/main.py` does it for the app, `tests/__init__.py`
  and `pyproject.toml` do it for tests.
