# Changelog

All notable changes to DeskOps are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

**How to update:** every pull request adds a line under **Unreleased**, in the right
group (Added, Changed, Fixed, Removed, Security). At release, rename **Unreleased** to
the version and date, tag the commit (`git tag v1.0.0`), and start a new
**Unreleased** section.

## [Unreleased]

Work towards **v1.0.0**, Phase 1: Ticketing Core (release due 7 Dec 2026).

### Added

- **Backend skeleton:** Express 5 + TypeScript API under `/api/v1`, Prisma with
  PostgreSQL, and `GET /api/v1/health`.
- **Authentication:**
  - `register` creates an organisation and its admin;
  - `login`, `refresh`, `logout` and `me`;
  - bcrypt password hashing;
  - 15-minute JWT access tokens;
  - refresh tokens stored hashed and rotated on every use.
- **Tenant context middleware:** the organisation is taken only from the access token.
- **Tickets:**
  - create, list and detail endpoints, scoped to the caller's organisation;
  - the detail endpoint returns the ticket's event history.
- **Ticket state machine (FR-1.02):** NEW → TRIAGED → ASSIGNED → IN_PROGRESS ⇄ ON_HOLD
  → RESOLVED → CLOSED. Illegal transitions are rejected.
- **Ticket history (FR-1.03):** every transition writes a `TicketEvent` with actor and
  timestamp in the same transaction.
- **Timeline names (FR-1.03):** raising a ticket writes a `TICKET_CREATED` event. Ticket
  detail returns each event's actor (name and role), who raised the ticket and the
  assigned technician; the list returns the assigned technician.
- **Assignment:** assigning a technician is safe under concurrency, with an automated
  test where 20 parallel requests produce exactly one assignment (AC-1.2).
- **Client rule (FR-1.08):** a resolved or closed ticket (not a merged one) can be
  reopened within 7 days through `PATCH /tickets/:ticketId/reopen`, with one of the five
  agreed reasons. It returns to the same technician, or to TRIAGED if they are inactive.
  Covered by automated tests.
- **Allowed actions:** ticket detail returns `allowedActions` for the signed-in user.
- **Technician list:** `GET /users?role=TECHNICIAN` for staff and Org Admin (names only).
- **Sample data (D-1.2):** `npm run db:seed` creates "Haldora Suites (sample)" with one
  login per role.
- **Merge duplicates (CR-1):** the duplicate closes, and its comments and watchers move
  to the original, in one transaction. Covered by an automated test.
- **Comments (FR-1.07):** public and internal comments, with internal comments hidden
  from residents.
- **Frontend:** Vite + React app that checks the backend connection.
- **Delivery:**
  - Dockerfiles for backend and frontend;
  - `docker-compose.yml` with Postgres;
  - GitHub Actions CI that type-checks and builds the backend, and lints and builds the
    frontend.
- **Docs:** technical design document with organisation model, permission matrix,
  state machine, event history and the CR-1 design; README.

### Changed

- `PATCH /tickets/:ticketId/status` no longer accepts `ASSIGNED` or `reasonCode`; use the
  assign and reopen endpoints.
- Reopening past the window, and concurrent status changes, return 409. A missing or
  unknown reopen reason returns 422.

### Security

- **Role checks on ticket routes (NFR-02):** each action follows the permission matrix,
  and residents and technicians see only their own tickets.

- Removed a tracked environment file from the repository and ignored `.env` files.
- Helmet security headers; CORS limited to the configured frontend origin.

### Fixed

- CI: Vitest native binding issue on GitHub Actions.

### Known issues

These must be fixed before v1.0.0 is accepted:

- **No tenant-isolation test (AC-1.1).** The test added in `82453d2` was replaced by a
  copy of the comment tests in `3d70f4f`.
- **Comment routes do not check ticket access (NFR-02).** Any signed-in user can read and
  add public comments on any ticket in their organisation.
- **Staff see every building.** Building scope needs the property models (FR-1.01).
- **CI does not run the tests (NFR-10).**
- **Not built yet:**
  - properties, units, residents and technician skills (FR-1.01);
  - attachments (FR-1.04);
  - email to ticket (FR-1.05);
  - real-time updates (FR-1.06);
  - OpenAPI at `/docs`;
  - jobs and dead-letter queue;
  - Sentry and structured logs;
  - audit view.
- **Transitions differ from the design doc:** hold reason, resolution note, reassign, and
  resolving straight from ASSIGNED are not built.
- **No staging or production deployment.**

[Unreleased]: https://github.com/piyushrastogi-17/DeskOps/commits/Piyush-Rastogi
