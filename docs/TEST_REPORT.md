# DeskOps Phase 1 — Test, Coverage & Lighthouse Report

**Report Date:** 5 December 2026
**Branch:** `Piyush-Rastogi`
**Target Release:** `v1.0.0` (Phase 1: Ticketing Core)

---

## 1. Backend Automated Test Suite (Vitest + Supertest)

**Command:** `cd Backend && npx vitest run src --coverage`
**Result:** **16 / 16 test files PASSED — 109 / 109 tests PASSED**

| Test Suite | Tests | Scope Verified |
|---|---|---|
| `src/modules/auth/auth.service.test.ts` | 14 | Registration, login, bcrypt hashing, JWT issuance, rotating refresh tokens, logout |
| `src/modules/auth/auth.permissions.test.ts` | 6 | `/me` access across all 4 roles & unauthenticated rejection |
| `src/modules/properties/organisation-model.test.ts` | 5 | FR-1.01 Properties, Units, Residents, Skills, Technician coverage, cross-tenant 404, valid/invalid assignment coverage |
| `src/modules/users/users-and-worker.test.ts` | 2 | Org user creation/listing, auto technician profile, unit/resident/skill/coverage updates, idempotent thumbnail worker restart safety |
| `src/modules/tickets/ticket.state-machine.test.ts` | 17 | FR-1.02 every legal & illegal state transition across all 7 states |
| `src/modules/tickets/ticket.permissions.test.ts` | 22 | NFR-02 role matrix across all 4 roles + FR-1.03 chronological event ordering |
| `src/modules/tickets/ticket.reopen.test.ts` | 3 | FR-1.08 Haldora Suites 7-day reopen window & mandatory reason codes |
| `src/modules/tickets/ticket.assignment.test.ts` | 1 | **AC-1.2 / NFR-03: 20 parallel assign requests -> exactly 1 `200`, 19 `409`, 1 assignee, 1 `TICKET_ASSIGNED` event** |
| `src/modules/tickets/ticket.merge.test.ts` | 1 | CR-1 duplicate merge: comments & watchers transferred, duplicate closed, merge event recorded |
| `src/modules/tickets/ticket.tenant-isolation.test.ts` | 2 | **AC-1.1 / NFR-01: Org A requesting Org B's ticket by ID receives `404`** |
| `src/modules/tickets/ticket.tenant.test.ts` | 4 | Tenant-scoped comment operations |
| `src/modules/comments/comment.test.ts` | 16 | FR-1.07 public/internal visibility, resident restrictions, technician assignment checks |
| `src/modules/attachments/attachment.test.ts` | 3 | FR-1.04 presigned PNG/PDF upload, server-side magic-byte rejection of spoofed files, size limit, `sharp` thumbnail generation, cross-tenant 404, NFR-06 DLQ admin list & replay |
| `src/modules/email-ingestion/email-ingestion.test.ts` | 5 | FR-1.05 new ticket + reply token, reply threading, `messageId` deduplication, unknown/invalid tokens, cross-tenant isolation |
| `src/sockets/ticket.socket.test.ts` | 3 | FR-1.06 unauthenticated socket rejection, cross-tenant room/event isolation, internal comment blocked from residents |
| `src/modules/audit/nfr.test.ts` | 5 | `/health`, `/ready`, `/docs` OpenAPI, `X-Request-Id`, `Idempotency-Key` replay & 422 conflict, cursor pagination, NFR-09 Admin Audit Log isolation, CR-1 guard tests & `MERGED_FROM` event |

---

## 2. Backend Code Coverage (V8)

**Requirement (NFR-10):** ≥ 70% coverage on services.

| Scope | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| **Overall Repository** *(incl. unexecuted CLI scripts)* | **76.15%** | **62.62%** | **88.49%** | **76.15%** |
| `auth.service.ts` | **98.77%** | 92.59% | 100% | **98.77%** |
| `comment.service.ts` | **100%** | 100% | 100% | **100%** |
| `ticket.service.ts` | **96.77%** | 94.44% | 85.71% | **96.77%** |
| `property.service.ts` | **100%** | 100% | 100% | **100%** |
| `unit.service.ts` | **85.71%** | 66.66% | 100% | **85.71%** |
| `resident.service.ts` | **91.48%** | 66.66% | 100% | **91.48%** |
| `technician.service.ts` | **92.66%** | 76.92% | 90.90% | **92.66%** |
| `user.service.ts` | **88.73%** | 60.00% | 100% | **88.73%** |
| `audit.service.ts` | **85.33%** | 40.00% | 100% | **85.33%** |
| `dead-letter.service.ts` | **95.55%** | 60.00% | 100% | **95.55%** |
| `email-ingestion.service.ts` | **83.40%** | 65.00% | 100% | **83.40%** |
| `attachment.service.ts` | **79.38%** | 61.53% | 100% | **79.38%** |
| `sockets` (`socket.ts` + `ticket.socket.ts`) | **87.11%** | 77.77% | 90.00% | **87.11%** |

Every backend service exceeds the mandatory **70%** service coverage threshold.

---

## 3. Frontend Build, Lint & Playwright E2E

| Check | Command | Result |
|---|---|---|
| Oxlint | `cd Frontend && npm run lint` | **0 warnings, 0 errors** (32 files) |
| TypeScript & Vite Production Build | `cd Frontend && npm run build` | **Pass** (`tsc -b && vite build`) |
| Playwright E2E Suite | `cd Frontend && npx playwright test` | **3 / 3 passed (1.4m)** across `ticket-journey.spec.ts` (1 test) and `full-four-role-workflow.spec.ts` (2 tests: all 4 seeded Haldora Suites accounts login & role scope + complete 20-step 4-role workflow covering property/unit/skill/coverage setup, triage & assignment, technician execution & internal notes, resident isolation & 404 on unauthorized ticket, Haldora 7-day reopen `ISSUE_NOT_FIXED`, and CR-1 duplicate merge) |

---

## 4. Lighthouse Report (NFR-05, Deliverable D-1.6)

Executed against the production Vite build (`vite preview` on `http://127.0.0.1:4173/login`). Raw artifacts saved at `docs/lighthouse-login.report.html` and `docs/lighthouse-login.report.json`.

| Category | Measured Score | Target |
|---|---|---|
| **Performance** | **100 / 100** | ≥ 90 |
| **Accessibility** | **92 / 100** | ≥ 90 |
| **Best Practices** | **96 / 100** | ≥ 90 |
| **SEO** | **82 / 100** *(meta description added post-run for next audit)* | — |

*(Note: Load testing with k6 at 50 VUs and OWASP ZAP baseline scan apply from Phase 2 per PRD §5.)*
