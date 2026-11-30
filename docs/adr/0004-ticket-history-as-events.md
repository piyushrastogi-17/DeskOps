# ADR 0004: Store ticket history as `TicketEvent` rows

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** DeskOps team
- **Requirements:** FR-1.02, FR-1.03, NFR-09

## Context

FR-1.02 requires a strict state machine (new, triaged, assigned, in progress, on hold,
resolved, closed, reopen within a window) where the API rejects illegal transitions.
FR-1.03 requires every transition to be stored with actor and timestamp, and the ticket
timeline to be built from those events.

## Options considered

1. **Full event sourcing:** the ticket's state is rebuilt from events. Cons: far more
   complex than Phase 1 needs.
2. **Status column only, plus a generic audit table.** Cons: the timeline would depend
   on a log meant for admins.
3. **Status column as the current state, plus an append-only `TicketEvent` row written
   in the same transaction as every change.**

## Decision

Option 3.

- The allowed transitions are one table in `ticket.state-machine.ts`:

  | From | To |
  |---|---|
  | NEW | TRIAGED |
  | TRIAGED | ASSIGNED (only through the assign endpoint) |
  | ASSIGNED | IN_PROGRESS |
  | IN_PROGRESS | ON_HOLD, RESOLVED |
  | ON_HOLD | IN_PROGRESS |
  | RESOLVED | CLOSED, IN_PROGRESS (reopen, see ADR 0006) |
  | CLOSED | none |

- `transitionTicket` checks the table, updates the ticket, and inserts a `TicketEvent`
  (`eventType`, `previousStatus`, `newStatus`, `actorId`, `reasonCode`, `createdAt`)
  inside one `prisma.$transaction`. Event types: `STATUS_CHANGED`, `TICKET_REOPENED`,
  `TICKET_MERGED`.
- `GET /tickets/:id` returns the events in time order for the timeline.

## Consequences

- History cannot drift from the ticket: both are written or neither is.
- `ticket.state-machine.test.ts` covers legal and illegal transitions.
- Follow-ups:
  - `reasonCode` is overloaded: it holds the reopen reason, but also `TICKET_ASSIGNED`
    and `MERGED_INTO:<id>`. Add an `ASSIGNED` event type and a `metadata` JSON column
    so `reasonCode` holds only reopen reasons.
  - The design doc (§5) plans one endpoint per action (`/triage`, `/resolve`, ...) and
    error codes such as `ILLEGAL_TRANSITION` (409). The code has one
    `PATCH /:ticketId/status` that takes a free status field. Move to per-action
    endpoints, or update the design doc.
  - The design doc plans immutable events enforced by a database trigger; not built yet.
  - The state machine does not yet check **who** may make each transition; the
    permission matrix §4.2 must be enforced (NFR-02).
  - Comment and attachment events, and a resident-safe filter of the timeline, are
    still to come. NFR-09's audit log for non-ticket records is a separate table.
