# DeskOps — Multi-Tenant Service Desk Platform (v1.0.0)

DeskOps is a multi-tenant service desk platform built for facilities management companies to manage properties, units, residents, technicians, and maintenance tickets with strict tenant isolation, role-based access control, real-time updates, attachments, inbound email threading, and full auditability.

**Phase 1 Release:** `v1.0.0` (Ticketing Core) · **Assigned Client:** Haldora Suites Pvt Ltd

---

## Implemented Capabilities (Phase 1)

- **FR-1.01 Organisation Model:** Multi-tenant `Organization`, `Property`, `Unit`, `Resident`, `Skill`, `Technician`, `TechnicianSkill`, and `TechnicianProperty` with database-enforced compound tenant foreign keys and technician property-coverage validation on assignment.
- **FR-1.02 Ticket Lifecycle:** Strict 7-state machine (`NEW → TRIAGED → ASSIGNED → IN_PROGRESS ⇄ ON_HOLD → RESOLVED → CLOSED`) with concurrency-safe conditional updates.
- **FR-1.03 Ticket History:** Immutable chronological `TicketEvent` timeline written transactionally with actor and timestamp.
- **FR-1.04 Attachments:** Presigned upload URLs (S3 / Cloudflare R2 or HMAC-signed local storage), 10 MB configurable limit, server-side magic-byte inspection (`PNG`, `JPEG`, `WEBP`, `GIF`, `PDF`), and BullMQ + `sharp` thumbnail worker with exponential backoff and dead-letter queue.
- **FR-1.05 Email-to-Ticket:** Inbound email webhook (`POST /api/v1/webhooks/email/inbound`) with `[TKT-...]` reply tokens, reply threading, `messageId` idempotency, and tenant isolation.
- **FR-1.06 Real-Time Updates:** Authenticated Socket.io server with tenant/role room authorization and live React query updates without page reload.
- **FR-1.07 Comments:** Public comments and staff-only internal notes enforced across REST and Socket.io.
- **FR-1.08 Haldora Suites Rule:** Resolved tickets can be reopened only within 7 days with a mandatory reason code (`ISSUE_NOT_FIXED`, `ISSUE_RECURRED`, `INCORRECT_RESOLUTION`, `OTHER`).
- **CR-1 Duplicate Merging:** Transactional merge closing the duplicate, moving comments & watchers to the original, and recording merge events on both tickets.
- **NFRs & Operations:** OpenAPI docs at `/docs`, cursor pagination, `Idempotency-Key` deduplication, `/health` & `/ready` probes, rate limiting, pino JSON logs with redaction, Sentry hooks, Admin Audit Log & Dead-Letter Queue UI, Docker Compose (Postgres + Redis + API + Worker + Frontend), Render Blueprint (`render.yaml`), and GitHub Actions CI with Gitleaks secret scanning.

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite 8, TanStack Query, React Hook Form, Zod, Tailwind CSS v4, Socket.io Client, Sentry React, Playwright
- **Backend:** Node.js 22, TypeScript, Express 5, Prisma 6, PostgreSQL 16, Redis 7, BullMQ, Socket.io, AWS SDK v3 (S3/R2), Sharp, Swagger UI, Pino, Sentry Node, Vitest, Supertest

---

## Local Setup

### Prerequisites
- Node.js 22+, PostgreSQL 16, Redis 7 (optional locally; included in Docker Compose), Docker Desktop (optional)

### 0. Windows Quick-Start (PowerShell Automation Scripts)
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1        # Install deps, run migrations & seed sample accounts
powershell -ExecutionPolicy Bypass -File .\scripts\start-dev.ps1    # Start Backend (5000) & Frontend (5173)
powershell -ExecutionPolicy Bypass -File .\scripts\check-health.ps1 # Verify /health, /ready, /docs, CORS & Frontend
powershell -ExecutionPolicy Bypass -File .\scripts\run-tests.ps1    # Run full Backend, Frontend & Playwright E2E suite
```

### 1. Backend
```bash
cd Backend
cp .env.example .env   # fill DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET
npm ci
npx prisma generate
npx prisma migrate deploy
npm run seed           # creates labelled Haldora Suites sample accounts
npm run dev            # API + Socket.io on http://localhost:5000 (Swagger at /docs)
npm run dev:worker     # optional: BullMQ worker (requires REDIS_URL)
```

### 2. Frontend
```bash
cd Frontend
cp .env.example .env
npm ci
npm run dev            # Vite dev server on http://localhost:5173
```

### 3. Docker Compose (Full Stack: Postgres + Redis + API + Worker + Frontend)
```bash
cp .env.docker.example .env.docker
docker compose up -d --build
docker compose exec backend npx prisma migrate deploy
docker compose exec backend npm run seed
```
- Frontend: http://localhost:3000
- Backend API & Swagger Docs: http://localhost:5000/docs

---

## Testing & Verification Commands

```bash
# Backend typecheck, build & Vitest suite with V8 coverage
cd Backend
npm run typecheck
npm run build
npm run test:coverage

# Frontend lint, production build & Playwright E2E
cd Frontend
npm run lint
npm run build
npm run test:e2e
```
# 🔐 Demo Login Credentials

Use the following credentials to explore the project dashboard.

## 🌐 Live Project
[Open Project Dashboard](https://deskops-web.onrender.com)

## 👤 Local Login Credentials

| Field | Details |
|---|---|
| Organization ID | 5ce54278-f4a0-4437-bbbb-217429030d11 |
| Email | admin@haldora-sample.local |
| Password | DeskOpsSample123! |

## 📝 Instructions

1. Open the live project URL.
2. Enter the Organization ID.
3. Enter the Email Address.
4. Enter the Password.
5. Click on Login to access the dashboard.

## ⚠️ Important Notes

- These are demo credentials created specifically for project evaluation.
- Use these credentials only for exploring the demo dashboard.
- Do not use personal or production credentials.
- Demo account data may be reset periodically.

---

## Documentation

- [Project Audit & Traceability Matrix](docs/PROJECT_AUDIT.md)
- [Technical Design Document](docs/TECHNICAL_DESIGN.md)
- [CR-1 Duplicate Merge Impact Estimate](docs/CR-1-IMPACT-ESTIMATE.md)
- [Test & Coverage Report](docs/TEST_REPORT.md)
- [Deployment & Operations Runbook](docs/DEPLOYMENT_RUNBOOK.md)
- [v1.0.0 Release Notes](docs/RELEASE_NOTES.md)
- [Architecture Decision Records](docs/adr/README.md)
- [Postman API Collection](docs/API_COLLECTION/deskops-v1.postman_collection.json)
