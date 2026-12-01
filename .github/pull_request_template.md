## What

<!-- What does this change? One or two sentences, plus a short list if it touches several areas. -->

## Why

<!-- Which requirement, task or bug does it serve? Link it: FR-1.xx, NFR-xx, AC-1.x, CR-1, or the LogicVeda task. -->

Requirement:

## How tested

<!-- Commands you ran and what you checked by hand. Say what you did NOT test. -->

- [ ] `npm run typecheck` and `npm test` pass in `Backend/` (if backend changed)
- [ ] `npm run lint` and `npm run build` pass in `Frontend/` (if frontend changed)
- [ ] New or changed behaviour has an automated test
- [ ] Protected routes: one permitted role and one denied role tested (NFR-02)
- [ ] New queries are tenant-scoped, and another organisation's record returns 404 (NFR-01)

## Screenshots

<!-- Required for any UI change: before and after, desktop and mobile width. Delete this section for backend-only changes. -->

## Checklist

- [ ] Conventional commit messages (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, ...)
- [ ] Schema changes are a Prisma migration, safe for the previous release (add first, remove later)
- [ ] No secrets, `.env` files or real customer data committed; `.env.example` updated if a variable was added
- [ ] `CHANGELOG.md` updated under **Unreleased**
- [ ] Docs updated if behaviour changed (design doc, ADR, runbook, README)
- [ ] I can explain every line of this change at the review
