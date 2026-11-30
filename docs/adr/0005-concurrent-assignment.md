# ADR 0005: Make assignment safe with a conditional update

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** DeskOps team
- **Requirements:** NFR-03, AC-1.2

## Context

AC-1.2: 20 parallel "assign" requests on one ticket must produce exactly one
assignment. NFR-03 requires that concurrent writes cannot corrupt data, using
transactions, unique constraints or row locks. A naive "read ticket, check it is
unassigned, then update" lets several requests pass the check before any of them writes.

## Options considered

1. **Pessimistic row lock** (`SELECT ... FOR UPDATE` via `$queryRaw`). Correct, but
   needs raw SQL in Prisma and holds a lock for the whole transaction.
2. **Optimistic version column** checked on update. Needs a schema change and retries.
3. **Conditional update (compare-and-set):** put the precondition in the `WHERE`
   clause of one `UPDATE` and check how many rows changed. Postgres applies row-level
   locking to the `UPDATE` itself, so only one request can match.

## Decision

Option 3. `assignTicket` runs in a transaction:

1. Check the assignee is an active `TECHNICIAN` in the same organisation.
2. `updateMany where { id, organizationId, status: TRIAGED, assignedToId: null }`
   set `{ assignedToId, status: ASSIGNED }`.
3. If `count === 0`, the ticket was already assigned or not eligible: return **409**
   and write nothing else.
4. Otherwise insert the `TicketEvent`.

This replaces the design doc's plan (§7, planned ADR 4) of a row lock plus a
`(ticketId, seq)` unique key on events: the conditional update gives the same guarantee
with less code and no raw SQL. The same pattern guards status transitions (`where status = <status we read>`) and the
merge in ADR 0007.

## Consequences

- `ticket.assignment.test.ts` fires 20 parallel requests and asserts exactly one
  success, one ticket assignee and one assignment event.
- Losers get a clear 409 instead of a silent overwrite.
- **Reassignment** (changing technician on an already-assigned ticket, which staff are
  allowed to do per the permission matrix) is not supported yet. When added, it must
  use the same pattern with the current `assignedToId` in the `WHERE` clause.
