
# DeskOps — Service Desk Platform

DeskOps is a multi-tenant service desk platform designed to help facilities teams manage maintenance requests, coordinate technicians, and maintain a clear record of ticket activity.

The Phase 1 focus is the **Ticketing Core**: ticket management, controlled status transitions, tenant isolation, comments, client-specific reopening rules, and duplicate-ticket handling.

## Features

- **Authentication and tenant-aware access:** Backend authentication and tenant-context middleware.
- **Ticket lifecycle:** Controlled ticket status transitions.
- **Haldora Suites client rule:** Resolved or closed tickets can be reopened within seven days with a mandatory reason code.
- **Comments:** Public comments and staff-only internal comments.
- **Duplicate ticket merge (CR-1):** Merge duplicate tickets into an original ticket, transfer comments and watchers, and close the duplicate.
- **API validation:** Request validation using Zod.
- **Automated tests:** Tests for key ticket and comment behaviours.
- **Docker-based infrastructure:** Containerised local development environment.

## Tech Stack

| Technology | Purpose |
|---|---|
| Node.js | Backend runtime |
| TypeScript | Type-safe development |
| Express.js | REST API |
| PostgreSQL | Database |
| Prisma | ORM |
| Redis | Infrastructure for caching/queues |
| Zod | Request validation |
| Vitest | Testing |
| Supertest | API testing |
| Docker | Containerisation |
| GitHub Actions | CI |

## Architecture

The backend follows a layered architecture to separate HTTP handling, business logic, data access and validation.

```text
backend/
├── src/
│   ├── app.ts
│   └── modules/
│       ├── auth/
│       ├── tickets/
│       └── comments/
├── prisma/
├── tests/
└── ...
```

### Module Responsibilities

- **Routes:** Define API endpoints.
- **Controllers:** Handle HTTP requests and responses.
- **Services:** Implement business logic.
- **Repositories:** Handle database operations.
- **Validation:** Validate incoming request payloads.
- **Tests:** Verify behaviour and access control.

## Implemented Features

### 1. Ticket State Machine

Ticket statuses include:

`NEW` · `TRIAGED` · `ASSIGNED` · `IN_PROGRESS` · `ON_HOLD` · `RESOLVED` · `CLOSED`

Transitions are controlled by the ticket workflow.

### 2. Haldora Suites Reopening Rule

Resolved or closed tickets (except merged ones) can be reopened within seven days of being resolved, with a mandatory reason code, through `PATCH /api/v1/tickets/:ticketId/reopen`. The ticket returns to the same technician.

Supported reason codes:

- `NOT_FIXED`
- `CAME_BACK`
- `PARTLY_DONE`
- `CAUSED_NEW_PROBLEM`
- `MARKED_RESOLVED_BY_MISTAKE`

### 3. Comments

- Public comments are visible to residents and permitted staff.
- Internal comments are restricted to authorised staff.
- Comment retrieval respects tenant and visibility rules.
- Comment creation is restricted for merged tickets.

### 4. Duplicate Ticket Merge — CR-1

The duplicate merge workflow consolidates duplicate requests into an original ticket, transfers relevant comments and watchers, and closes the duplicate while retaining the merge record.

## Prerequisites

- Node.js 22
- npm
- Docker
- Docker Compose
- PostgreSQL
- Redis

## Getting Started

### 1. Clone the repository

```bash
git clone <repository-url>
cd DeskOps/backend
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file using `.env.example` as a reference.

Never commit real credentials, tokens, or production secrets.

### 4. Start infrastructure

Start the PostgreSQL and Redis services using the project's Docker Compose configuration.

```bash
docker compose up -d
```

### 5. Run database migrations

```bash
npx prisma migrate dev
```

### 6. Create the sample logins (optional)

Creates "Haldora Suites (sample)" with an admin, staff, technician and resident login,
and prints the organisation ID and emails. Set `SEED_PASSWORD` in `.env` first.

```bash
npm run db:seed
```

### 7. Start the backend

```bash
npm run dev
```

## Testing

Focused tests used during development:

```bash
npx vitest run src/modules/tickets/ticket.reopen.test.ts
npx vitest run src/modules/comments/comment.test.ts
npx tsc --noEmit
```

## API

The backend exposes versioned REST API endpoints under:

```text
/api/v1
```

Comments endpoint:

```text
/api/v1/comments
```

Refer to the API route definitions and project documentation for the complete endpoint list and payload specifications.

## Security and Tenant Isolation

- Tenant context is derived from authenticated request context.
- Tenant-owned operations must be scoped to the relevant organisation.
- Public and internal comment visibility is enforced.
- Request payloads are validated.
- Secrets must be stored in environment variables.
- Cross-tenant data access must be restricted.

## Change Request CR-1

### Duplicate Ticket Merge

The change request consolidates duplicate tickets into an original ticket.

- The duplicate ticket is closed.
- Comments are transferred to the original ticket.
- Watchers are transferred to the original ticket.
- The merge operation retains an auditable record.

## Development Workflow

1. Work on a feature branch.
2. Implement the feature in the relevant module.
3. Add or update tests.
4. Run focused tests and TypeScript checks.
5. Commit changes using clear commit messages.
6. Push changes and verify CI.

## Project Status

Phase 1 development includes the ticketing workflow, Haldora Suites reopening rule, comments, and duplicate-ticket merge.

Deployment URLs, production release status, complete API documentation, and additional acceptance-test evidence should be added once verified.

## License

Add the applicable license information here if the project is distributed under a license.
