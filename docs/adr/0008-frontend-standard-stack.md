# ADR 0008: Align the frontend with the programme's standard stack

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** DeskOps team
- **Requirements:** PRD §7 (technology standard)

## Context

PRD §7 fixes the frontend stack so any mentor can review any repository:
**React 18 + TypeScript (Vite), TanStack Query, React Hook Form + Zod, Tailwind CSS,
Playwright**. "A deviation needs the mentor's written approval and an ADR."

The frontend was scaffolded with the current Vite template, which installed **React 19**
and none of the required libraries. As of this ADR it is a single page that calls
`/api/v1/health`; no product screens exist yet.

## Options considered

1. **Keep React 19 and plain CSS, and ask the mentor for written approval.**
   Pros: no change now. Cons: approval is not guaranteed and would arrive late; we
   would still have to choose libraries for data fetching, forms and routing; reviewers
   expect the standard.
2. **Switch to the standard now.** Pros: no approval needed; the libraries solve
   problems we are about to hit (server state, forms, routing); almost nothing to
   migrate because there are no screens. Cons: a small dependency change and one
   rebuild.

## Decision

Option 2. The frontend uses:

| Need | Library |
|---|---|
| UI | React **18** + TypeScript, built with Vite |
| Server state and caching | TanStack Query |
| Forms and validation | React Hook Form + Zod (`@hookform/resolvers`) |
| Styling | Tailwind CSS (Vite plugin) |
| Routing | React Router (recommended by the frontend blueprint) |
| End-to-end tests | Playwright (added with the first real user journey) |

The app is wrapped in `QueryClientProvider` and `BrowserRouter` in `main.tsx`, and
the brand colours from the Figma design (teal primary `#0F766E`) are Tailwind theme
tokens in `index.css`.

## Consequences

- No deviation from §7, so no mentor approval is needed for the frontend.
- New screens follow the folder layout in the frontend blueprint (`pages/`,
  `features/`, `services/`, `layouts/`).
- Linting stays on **oxlint** (already in CI). §7 does not name a linter, so this is
  not a deviation.
- Follow-up: add Playwright with the first journey (login, raise ticket, close), and run
  it in CI (NFR-10).
