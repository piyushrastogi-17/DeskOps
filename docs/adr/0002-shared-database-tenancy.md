# ADR 0002: Shared database with an `organizationId` on every row

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** DeskOps team
- **Requirements:** NFR-01, AC-1.1, permission matrix §4.6

## Context

DeskOps is multi-tenant: each facilities company (for us, Haldora Suites) is an
organisation, and one must never see another's data. NFR-01 requires that every table
carries `organisationId` and every query is scoped by middleware, never by hand. A user
of organisation A who asks for organisation B's record must get **404**, not 403, so
the API does not reveal that the record exists.

## Options considered

1. **Database per tenant.** Strongest isolation. Cons: migrations per tenant, not
   possible on a free Neon/Supabase tier, overkill for Phase 1.
2. **Schema per tenant** in one Postgres. Cons: Prisma handles dynamic schemas poorly.
3. **Shared tables with an `organizationId` column**, taken from the signed access
   token. Simple, works with Prisma and free tiers. Cons: one missed filter leaks data,
   so scoping must be enforced centrally and tested.

## Decision

Option 3. Every model except `Organization` has `organizationId` and composite indexes
that start with it. The organisation comes **only from the JWT**:
`authenticate` puts it on `req.auth`, and `requireTenant` copies it to `req.tenant`.
It is never read from the URL or body. Lookups use `findFirst({ id, organizationId })`
so a cross-tenant ID returns nothing, which the controller turns into 404.

## Consequences

- **The AC-1.1 test is currently missing.** It was added in commit `82453d2`
  (`ticket.tenant.test.ts`), but commit `3d70f4f` replaced that file's contents with a
  copy of the comment tests. Restore it: organisation A requests organisation B's
  ticket by ID and receives 404. This blocks release acceptance.
- **Known gap against NFR-01:** scoping is currently written by hand in every
  repository function. A forgotten `organizationId` would not be caught.
  Follow-up, as already planned in the design doc (§10, planned ADR 1): add a Prisma
  Client extension that injects `organizationId` from the
  request context into every query on tenant tables, then remove the hand-written
  filters. Add the 404 test for every new resource (comments, attachments, users).
- Child rows (comments, events, watchers) also carry `organizationId`, so they can be
  scoped without a join.
