# DeskOps Phase 1 — Technical Design Document (v1.0.0)

**Product:** DeskOps — Multi-Tenant Service Desk Platform with an SLA Engine
**Release:** Phase 1 Ticketing Core (`v1.0.0`)
**Assigned Client:** Haldora Suites Pvt Ltd
**Updated:** 5 December 2026 (aligned to verified repository implementation)

---

## 1. Architecture Overview

DeskOps is structured as a monorepo with two decoupled runtime applications backed by PostgreSQL, Redis, S3-compatible object storage, BullMQ workers, and Socket.io real-time updates:

- **Frontend (`Frontend/`):** React 18, TypeScript, Vite 8, TanStack Query, React Hook Form + Zod, Tailwind CSS v4, Socket.io Client, Sentry React, Playwright E2E.
- **Backend API (`Backend/src/server.ts`):** Node.js 22, TypeScript, Express 5 in strict layers (`routes -> controllers -> services -> repositories -> Prisma`), Zod validation, Swagger/OpenAPI at `/docs`, Socket.io server, pino structured JSON logging, Sentry Node.
- **Background Worker (`Backend/src/worker.ts`):** BullMQ worker consuming the `attachment-thumbnails` queue on Redis, generating WebP thumbnails with `sharp`, retrying with exponential backoff (5 attempts, 1 s base), and recording permanent failures to the `dead-letter` queue + `DeadLetterJob` table.
- **Database (`Backend/prisma/schema.prisma`):** PostgreSQL 16 managed exclusively through additive Prisma migrations (8 migrations).

---

## 2. Multi-Tenant Isolation Strategy (NFR-01, AC-1.1)

1. Every tenant-owned table carries a mandatory non-null `organizationId` column and composite indexes beginning with `organizationId`.
2. Tenant identity is derived exclusively from the verified JWT access token (`authenticate` -> `req.auth` -> `requireTenant` -> `req.tenant`). Client-supplied `organizationId` values in request bodies or URLs are never trusted on authenticated routes.
3. Database-level compound unique keys `(id, organizationId)` and composite foreign keys (`(propertyId, organizationId)`, `(unitId, organizationId)`, `(ticketId, organizationId)`, `(userId, organizationId)`, `(technicianId, organizationId)`, `(skillId, organizationId)`) make cross-tenant relational links impossible even inside PostgreSQL.
4. Cross-tenant record lookups by ID return `404 Not Found` (never `403`), avoiding record-existence disclosure.
5. Tenant scoping extends to WebSocket rooms (`org:<orgId>:staff`, `ticket:<orgId>:<ticketId>:public|staff`), BullMQ job payloads (`organizationId`), attachment storage keys (`tenants/<orgId>/tickets/<ticketId>/...`), inbound email token lookups, audit logs, and dead-letter job records.

---

## 3. Organisation Model (FR-1.01)

| Entity | Table | Purpose & Key Relationships |
|---|---|---|
| Organisation | `Organization` | Facilities company tenant (e.g. Haldora Suites Pvt Ltd) |
| User | `User` | Authenticated account (`ORGANIZATION_ADMIN`, `SERVICE_DESK`, `TECHNICIAN`, `RESIDENT`) |
| Property | `Property` | Managed residential or office building belonging to one Organization |
| Unit | `Unit` | Apartment or office belonging to a same-tenant Property (`@@unique([organizationId, propertyId, label])`) |
| Resident | `Resident` | Occupant associated with a same-tenant Unit and optional portal `User` |
| Skill | `Skill` | Tenant-scoped maintenance trade (e.g. Plumbing, Electrical, HVAC) |
| Technician | `Technician` | Field worker profile linked 1:1 to a `TECHNICIAN` User |
| TechnicianSkill | `TechnicianSkill` | Many-to-many join enforcing same-tenant Technician and Skill |
| TechnicianProperty | `TechnicianProperty` | Many-to-many join defining property coverage enforced during ticket assignment |

**Assignment Coverage Rule:** When a ticket is linked to a `propertyId`, `PATCH /api/v1/tickets/:ticketId/assign` verifies inside the transaction that the target technician covers that property via `TechnicianProperty`, rejecting uncovered assignments with HTTP `400`.

---

## 4. Role-Based Permission Matrix (NFR-02)

| Action | Organization Admin | Service Desk | Technician | Resident |
|---|---|---|---|---|
| Create ticket | Yes | Yes | No (403) | Yes |
| List / view tickets | All in org | All in org | Assigned only (404 others) | Own only (404 others) |
| Transition status | Yes | Yes | Assigned only (404 others) | No (403) |
| Assign technician | Yes | Yes | No (403) | No (403) |
| Merge duplicate (CR-1) | Yes | Yes | No (403) | No (403) |
| Public comments | Yes | Yes | Assigned tickets only | Own tickets only |
| Internal staff comments | Yes | Yes | Assigned tickets only | No (403 create / filtered on read) |
| Upload / view attachments | Yes | Yes | Assigned tickets only | Own tickets only |
| Delete attachments | Yes | No (403) | No (403) | No (403) |
| Manage properties, units, skills, technician coverage, users | Yes | Read-only (403 writes) | Limited read (403 writes) | Limited read (403 writes) |
| Manage residents | Yes | Yes | No (403) | Read own only |
| View audit log (NFR-09) & Dead-Letter Queue (NFR-06) | Yes | No (403) | No (403) | No (403) |

---

## 5. Ticket Lifecycle State Machine & Haldora Suites Client Rule (FR-1.02, FR-1.03, FR-1.08)

Central transition table (`Backend/src/modules/tickets/ticket.state-machine.ts`):

- `NEW` → `TRIAGED`
- `TRIAGED` → `ASSIGNED` (via atomic concurrent-safe `PATCH /api/v1/tickets/:ticketId/assign`)
- `ASSIGNED` → `IN_PROGRESS`
- `IN_PROGRESS` → `ON_HOLD` | `RESOLVED`
- `ON_HOLD` → `IN_PROGRESS`
- `RESOLVED` → `CLOSED` | `IN_PROGRESS` *(reopen subject to Haldora Suites rule)*
- `CLOSED` → *(terminal)*

### Haldora Suites Reopening Rule (FR-1.08, AC-1.5)
- Resolving a ticket sets `resolvedAt = now()` and `reopenUntil = now() + 7 days`.
- Reopening (`RESOLVED -> IN_PROGRESS`) is permitted **only within 7 days** of `resolvedAt`. Requests outside the 7-day window are rejected with HTTP `400`.
- Reopening requires a valid `reasonCode` from the fixed enum:
  - `ISSUE_NOT_FIXED`
  - `ISSUE_RECURRED`
  - `INCORRECT_RESOLUTION`
  - `OTHER`
- Every transition writes an immutable `TicketEvent` inside the same database transaction with `organizationId`, `ticketId`, `actorId`, `eventType`, `previousStatus`, `newStatus`, `reasonCode`, and `createdAt`.

---

## 6. Concurrency, Idempotency & Asynchronous Processing (NFR-03, NFR-04, NFR-06)

- **Concurrent Assignment (AC-1.2):** `assignTicket` runs inside `prisma.$transaction` using an atomic conditional `updateMany({ where: { id, organizationId, status: TRIAGED, assignedToId: null } })`. Twenty parallel assignment requests deterministically produce 1 `200`, 19 `409`, 1 assigned technician, and 1 `TICKET_ASSIGNED` event.
- **Duplicate Ticket Merge (CR-1):** Runs in one atomic transaction transferring comments and deduplicated watchers to the original, closing the duplicate via conditional update, and writing `TICKET_MERGED` events on both tickets.
- **Idempotency Keys (NFR-04):** `Idempotency-Key` header on `POST /api/v1/tickets` and `POST /api/v1/comments/:ticketId` caches `(organizationId, key, requestHash, response)` for 24 h; matching retries replay the response (`Idempotency-Replayed: true`), mismatched bodies return `422`.
- **Inbound Email Idempotency (FR-1.05):** `EmailIngestionLog` enforces `@@unique([organizationId, messageId])`.
- **Background Queue & DLQ (FR-1.04, NFR-06):** BullMQ `attachment-thumbnails` queue retries 5 times with exponential backoff (1 s base). Failed jobs land in BullMQ `dead-letter` and `DeadLetterJob` for admin visibility and replay.

---

## 7. Security & Observability (NFR-07, NFR-08, NFR-09)

- **Authentication:** `bcryptjs` (cost 12), 15-minute JWT access tokens, SHA-256 hashed rotating refresh tokens stored in `HttpOnly; SameSite=Strict` cookies.
- **API Protections:** Helmet headers, CORS origin allow-list (`CLIENT_URL` + `CORS_ALLOWED_ORIGINS`), `express-rate-limit` on auth and webhook endpoints, strict Zod validation, server-side magic-byte file verification (`PNG`, `JPEG`, `WEBP`, `GIF`, `PDF`), safe error responses without stack traces.
- **Observability:** `pino` + `pino-http` structured JSON logs with `X-Request-Id` propagation and automatic redaction of `authorization`, `cookie`, passwords, and tokens; `@sentry/node` and `@sentry/react` wired via `SENTRY_DSN` / `VITE_SENTRY_DSN`; `/health` (liveness) and `/ready` (DB + Redis readiness).
- **Audit Trail:** `AuditLog` records actor, role, organization, entity, entityId, action, changes, requestId, and timestamp, surfaced in the Admin `Audit & Jobs` UI.
- **ADRs:** Recorded in `docs/adr/0001` through `docs/adr/0012`.
