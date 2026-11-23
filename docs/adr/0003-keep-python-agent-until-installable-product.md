# ADR 0003: Keep the Python agent until the installable product

- **Status:** accepted
- **Date:** 2026-11-23

## Context

The long-term agent is a single installable binary with a tray icon and signed installers
for Windows, macOS and Linux. Python is a poor fit for that: bundling an interpreter is large,
code signing and notarisation of frozen Python apps is fiddly, and start-up is slow.

But that product is Phase 5. Phases 1 to 4 are about the editor, git, running code, remote
access and accounts, and for now the only user runs Tether from a clone of the repository.
The Python / FastAPI agent already works, is layered (ADR 0001) and has unit, integration
and API tests on Windows and Linux.

## Decision

1. **Keep the Python / FastAPI agent for Phases 1 to 4.** New agent features (merge, git,
   run, Tailscale transport, relay client) are added to it, following the existing layers.
2. **The protocol is the boundary.** Everything the phone relies on is described in
   `packages/protocol/`, and the agent's behaviour is pinned down by API tests against that
   contract, not by Python-specific details.
3. **Rewrite in Go for Phase 5**, with a Tauri window and tray, once the protocol has settled.
   The Go agent must pass the same protocol-level tests.

## Alternatives considered

- **Rewrite in Go now.** Would cost weeks before any user-visible feature and would chase a
  protocol that is still changing (hello, merge, git, run messages are all still to come).
- **Ship the Python agent with PyInstaller.** Possible, but it still lacks a tray, signing and
  auto-update, and would be thrown away anyway.

## Consequences

- No installers until Phase 5; running Tether needs Python 3.10+ and the setup scripts.
- Each protocol change must be documented in `packages/protocol/` before it is implemented,
  so the Go agent later has a full, written contract to implement.
- The `hello` message (protocol v0.2) carries the protocol and agent versions, so a phone can
  tell which agent it is talking to when two implementations exist.
