# ADR 0002: Phone app in Next.js, React and TypeScript

- **Status:** accepted
- **Date:** 2026-11-23
- **Supersedes:** the "no build step" consequence of [ADR 0001](0001-layered-monorepo-structure.md)

## Context

`apps/mobile-web` is plain ES modules with no build step. That kept v0.1 small, but the
next versions need things that are hard without one:

- a real code editor (syntax highlighting, bracket matching, undo history, IME-safe input),
- typed protocol messages, so a renamed field breaks the build instead of a phone at runtime,
- around 80 designed screens (editing, git, run, connection, accounts) that share components,
- later a marketing site and an account area that reuse the same design tokens.

Hand-wiring DOM updates for that many screens in untyped JavaScript would make every new
feature slower and riskier.

## Decision

1. **New app at `apps/web`**: Next.js (App Router), React and TypeScript.
2. **Static export** (`output: 'export'`, `trailingSlash: true`, unoptimised images). The build is
   a folder of HTML, JS and CSS that the desktop agent serves. There is no Node server at runtime,
   so the agent stays the only process on the PC.
3. **Client components only** for the app. Navigation inside the app is client-side view state,
   so the export needs only `index.html` and the agent can serve it with one fallback rule.
4. **One app, route groups**: `(app)` now, `(marketing)` in Phase 6, sharing `src/design/tokens.css`.
5. **CodeMirror 6** for the editor: modular, works with mobile virtual keyboards, has language
   packs for the languages we care about, and is themeable from CSS variables.
6. **Feature folders** as in ADR 0001 (`core/`, `features/`, `components/`, `design/`), with the
   rule that features never import each other.
7. **Tests**: Vitest and React Testing Library for units; Playwright for one end-to-end smoke test from Phase 2.

`apps/mobile-web` stays until `apps/web` reaches parity, then it is removed.

## Alternatives considered

- **Keep plain ES modules.** No tooling, but no types, and CodeMirror 6 is distributed as npm
  packages that expect a bundler.
- **Vite + React SPA.** Equally good for the app today. Next.js wins because Phase 6 adds a
  marketing site, and one framework with route groups is simpler than two.
- **Monaco editor.** Excellent on desktop, poor on mobile keyboards and much heavier.

## Consequences

- Node.js and `npm` are needed to build the phone app. Users running from source run
  `npm run build` once (the setup scripts do it); later installers ship the built folder.
- The agent serves a build folder (`TETHER_WEB_DIR`, default `apps/web/out`) instead of source files.
- A new CI workflow runs lint, typecheck, tests and build for `apps/web`.
- Protocol types are written by hand in TypeScript for now; generating them from
  `packages/protocol` is planned for Phase 4.
