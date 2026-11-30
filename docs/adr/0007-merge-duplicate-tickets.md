# ADR 0007: Merge duplicate tickets in one transaction (CR-1)

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** DeskOps team
- **Requirements:** CR-1, AC-1.4, permission matrix §4.2

## Context

Change request CR-1 (issued 21 Nov): "Merge duplicate tickets: the duplicate closes, and
its comments and watchers move to the original." A half-finished merge (comments moved
but duplicate still open, or the reverse) would corrupt both tickets, and two staff
might merge the same duplicate at once.

## Options considered

1. **Soft link only:** mark the duplicate and show the original's link, leave
   comments in place. Cons: does not meet CR-1 ("move to the original").
2. **Copy comments and watchers** to the original. Cons: duplicates data, and the
   copies drift from the source.
3. **Move rows and close the duplicate in one database transaction**, recording the
   link on the duplicate.

## Decision

Option 3. `PATCH /api/v1/tickets/:ticketId/merge` with the original's ID runs one
`prisma.$transaction` that:

1. Rejects self-merge, tickets from another organisation (404), a duplicate that is
   already merged, and an original that is itself merged (no chains).
2. Re-points the duplicate's comments to the original.
3. Copies watchers to the original with `skipDuplicates` (the `@@unique([ticketId, userId])`
   constraint prevents double-watching), then deletes the duplicate's watchers.
4. Closes the duplicate and sets `mergedIntoId` with a conditional update
   (`mergedIntoId: null` and unchanged status, see ADR 0005); if no row matches, the
   whole transaction rolls back.
5. Writes a `TICKET_MERGED` event on the duplicate.

## Consequences

- All or nothing: a failure at any step leaves both tickets as they were.
- `ticket.merge.test.ts` covers the happy path (comments and watchers move, duplicate
  closes). The guards (self-merge, already merged, cross-tenant, concurrent merge) have
  no tests yet; CR-1 asks for a test for each behaviour.
- A merged ticket is `CLOSED`, and `CLOSED` has no transitions, so it cannot be
  reopened, as the permission matrix requires. Reopen the original instead.
- Follow-ups:
  - The original ticket gets no event, so its timeline does not show the merge. Add a
    `DUPLICATE_MERGED_IN` event on the original.
  - Moved comments lose the fact that they came from the duplicate; consider a
    `mergedFromTicketId` column.
  - Restrict merge to staff and Org Admin (NFR-02); any signed-in role can call it today.
  - Write the CR-1 impact estimate (what changed, effort, risk) for the release notes
    (AC-1.4, D-1.7).
