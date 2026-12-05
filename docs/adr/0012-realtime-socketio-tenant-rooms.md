# ADR 0012: Authenticated Socket.io Rooms with Tenant & Role Isolation (FR-1.06)

- **Status:** Accepted
- **Date:** 2026-12-05
- **Deciders:** DeskOps team
- **Requirements:** FR-1.06, NFR-01, NFR-02

## Context

Signed-in users must see ticket status changes, assignments, merges, and comments without reloading the page, while strictly upholding NFR-01 (no cross-tenant leakage) and FR-1.07 (residents must never receive internal staff notes).

## Decision

1. Attach Socket.io to the Express HTTP server (`Backend/src/sockets/socket.ts`) and verify the JWT access token during the handshake middleware, confirming the user is active in PostgreSQL before accepting the connection.
2. Segregate rooms strictly by tenant and visibility:
   - `org:<orgId>:staff`: joined automatically ONLY by `ORGANIZATION_ADMIN` and `SERVICE_DESK`.
   - `ticket:<orgId>:<ticketId>:public`: joined via `ticket:subscribe` ONLY after verifying the exact same REST repository ticket-access rules (tenant match, resident ownership, technician assignment).
   - `ticket:<orgId>:<ticketId>:staff`: joined additionally ONLY for non-resident roles (`ORGANIZATION_ADMIN`, `SERVICE_DESK`, assigned `TECHNICIAN`).
3. Internal comments emit exclusively to `ticket:<orgId>:<ticketId>:staff` and `org:<orgId>:staff`. Public events emit to `ticket:<orgId>:<ticketId>:public` and `org:<orgId>:staff`.
4. The React frontend (`Frontend/src/services/socket.ts`) subscribes via `useTicketRealtime` and invalidates TanStack Query caches on incoming events, ensuring UI state always reconciles cleanly across reconnects.

## Consequences

- Authorization is enforced 100% server-side before room join and emission — never via client-side filtering.
- Automated Socket.io integration tests verify unauthenticated rejection, cross-tenant isolation, and internal-comment isolation from residents.
