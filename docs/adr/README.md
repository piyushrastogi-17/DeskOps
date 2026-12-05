# Architecture Decision Records

Each architectural decision that could reasonably be questioned is recorded here as a
one-page ADR (PRD §8, "Engineering rules"; NFR-11). An ADR says what we decided, what
else we considered, and what it costs us.

## How to add one

1. Copy [0000-template.md](0000-template.md) to `NNNN-short-title.md`, using the next number.
2. Fill it in, keep it to one page, and open a pull request.
3. Add a row to the index below.
4. To change a decision, write a new ADR that supersedes the old one. Do not rewrite history.

## Index

| ADR | Title | Status | Requirements |
|---|---|---|---|
| [0001](0001-express-layered-backend.md) | Use Express with layered modules for the backend | Accepted | §7, NFR-04 |
| [0002](0002-shared-database-tenancy.md) | Shared database with an `organizationId` on every row | Accepted | NFR-01, AC-1.1 |
| [0003](0003-auth-jwt-rotating-refresh-tokens.md) | Short-lived JWT access tokens with rotating refresh tokens | Accepted | NFR-07 |
| [0004](0004-ticket-history-as-events.md) | Store ticket history as `TicketEvent` rows | Accepted | FR-1.02, FR-1.03 |
| [0005](0005-concurrent-assignment.md) | Make assignment safe with a conditional update | Accepted | NFR-03, AC-1.2 |
| [0006](0006-client-reopen-rule.md) | Haldora Suites reopen rule: 7-day window and fixed reason codes | Accepted | FR-1.08, AC-1.5 |
| [0007](0007-merge-duplicate-tickets.md) | Merge duplicate tickets in one transaction (CR-1) | Accepted | CR-1, AC-1.4 |
| [0008](0008-frontend-standard-stack.md) | Align the frontend with the programme's standard stack | Accepted | §7 |
| [0009](0009-organisation-model-compound-fks.md) | Organisation model with database-enforced compound tenant foreign keys | Accepted | FR-1.01, NFR-01 |
| [0010](0010-attachments-s3-and-bullmq-worker.md) | Presigned attachments with server-side signature checks & BullMQ thumbnail worker | Accepted | FR-1.04, NFR-06, NFR-07 |
| [0011](0011-email-to-ticket-webhook.md) | Inbound email-to-ticket mock webhook & reply token threading | Accepted | FR-1.05, NFR-01, NFR-03 |
| [0012](0012-realtime-socketio-tenant-rooms.md) | Authenticated Socket.io rooms with tenant & role isolation | Accepted | FR-1.06, NFR-01, NFR-02 |
