# Changelog

All notable changes to DeskOps are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

Release candidate for **v1.0.0** (Phase 1: Ticketing Core).

### Added

- **FR-1.01 Organisation model:** `Property`, `Unit`, `Resident`, `Skill`, `Technician`, `TechnicianSkill`, and `TechnicianProperty` models with composite tenant foreign keys, full REST APIs (`/properties`, `/units`, `/residents`, `/skills`, `/technicians`, `/users`), Admin UI screens, and technician property-coverage validation on ticket assignment.
- **FR-1.04 Attachments & BullMQ worker:** Presigned upload/download flow (S3/R2 compatible + HMAC-signed local fallback), 10 MB size enforcement, server-side magic-byte inspection (`PNG`, `JPEG`, `WEBP`, `GIF`, `PDF`), `sharp` WebP thumbnail generation, BullMQ retries with exponential backoff, standalone worker (`src/worker.ts`), and Dead-Letter Queue with admin replay API and UI.
- **FR-1.05 Email-to-ticket:** Inbound email webhook (`POST /api/v1/webhooks/email/inbound`) with `[TKT-...]` reply token generation, reply threading, `messageId` deduplication, and cross-tenant isolation.
- **FR-1.06 Real-time updates:** Authenticated Socket.io server with tenant/role room authorization, live ticket/comment/assignment/merge broadcasts, and frontend `useTicketRealtime` live synchronization.
- **NFR-04 API standards:** OpenAPI 3.0.3 documentation at `/docs` and `/docs/openapi.json`, Postman API collection in `docs/API_COLLECTION/`, cursor pagination and filtering on `GET /api/v1/tickets`, `Idempotency-Key` middleware on create endpoints, and uniform error responses with `X-Request-Id`.
- **NFR-06 / NFR-07 / NFR-08 / NFR-09:** `/health` and `/ready` (DB + Redis) endpoints, graceful shutdown, auth & webhook rate limiting, multi-origin CORS allow-list, pino structured JSON logs with secret redaction, Sentry backend & frontend hooks, `AuditLog` tracking + Admin `Audit & Jobs` UI, and Gitleaks secret scanning in CI.
- **Frontend complete user journeys:** `TicketDetailPage` (lifecycle transitions, technician assignment, Haldora Suites 7-day reopen modal, CR-1 merge duplicate dialog, attachments, public/internal comments, chronological timeline), `PropertiesPage`, `TechniciansPage`, and `AuditPage`.
- **Delivery & Docs:** Updated `docker-compose.yml` (Postgres + Redis + API + Worker + Frontend), multi-stage `Backend/Dockerfile`, `render.yaml` Blueprint, idempotent Haldora Suites seed script (`prisma/seed.ts`), ADRs 0009–0012, `PROJECT_AUDIT.md`, `TECHNICAL_DESIGN.md`, `CR-1-IMPACT-ESTIMATE.md`, `TEST_REPORT.md`, `DEPLOYMENT_RUNBOOK.md`, and `RELEASE_NOTES.md`.

### Changed

- **CR-1 Duplicate merge:** Now writes a `TICKET_MERGED` (`MERGED_FROM`) event on the original ticket in addition to the duplicate, emits real-time Socket.io events, and logs to `AuditLog`.
- **CI pipeline:** `.github/workflows/ci.yml` now executes Gitleaks secret scanning, PostgreSQL/Redis service containers, Prisma migrations, full Vitest suite with coverage, frontend lint/build, and Playwright E2E tests.

### Removed

- Removed unused walking-skeleton file `Backend/src/index.ts`.
