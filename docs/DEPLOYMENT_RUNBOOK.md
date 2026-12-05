# DeskOps — Production Deployment & Operations Runbook

**Deliverable:** D-1.8 (NFR-06, NFR-11)
**Target Environments:** Local Docker, Render Staging, Render Production

---

## 1. Architecture & Services

| Service | Runtime | Root Dir | Health / Readiness |
|---|---|---|---|
| `deskops-api` | Node.js 22 (Express + Socket.io) | `Backend` | `GET /health` · `GET /ready` |
| `deskops-worker` | Node.js 22 (BullMQ Thumbnail Worker) | `Backend` | Process logs + Redis heartbeats |
| `deskops-web` | Static React 18 SPA (Nginx / Render Static) | `Frontend` | `GET /status` |
| PostgreSQL 16 | Managed Postgres (Neon / Supabase / Render) | — | `SELECT 1` via `/ready` |
| Redis 7 | Managed Redis (Upstash / Render Key-Value) | — | `PING` via `/ready` |
| Object Storage | S3-compatible (Cloudflare R2 / AWS S3) | — | Presigned PUT/GET URLs |

---

## 2. Deployment Procedure (Render)

A ready-to-use Render Blueprint is committed at `render.yaml`.

### First-Time Staging & Production Setup
1. Provision PostgreSQL 16 (Neon / Supabase) and Redis 7 (Upstash) separately for **staging** and **production**.
2. Provision an S3-compatible private bucket (Cloudflare R2 or AWS S3) with CORS allowing `PUT` from the frontend URL.
3. In Render Dashboard, create a Blueprint or individual services from `render.yaml`:
   - `deskops-api`: Build `npm ci && npx prisma generate && npm run build`, Pre-Deploy `npx prisma migrate deploy`, Start `npm start`, Health Check `/ready`.
   - `deskops-worker`: Build `npm ci && npx prisma generate && npm run build`, Start `npm run worker`.
   - `deskops-web`: Build `npm ci && npm run build`, Publish `dist`, SPA rewrite `/* -> /index.html`.
4. Configure all `sync: false` secrets in Render Dashboard (never commit secrets).
5. Seed labelled sample data on staging/demo environment only:
   ```bash
   cd Backend && npm run seed
   ```

### Standard Release Order
1. Confirm GitHub Actions CI (`secret-scan`, `backend`, `frontend`, `e2e`) is green on the release commit.
2. Deploy `deskops-api` — Render runs `npx prisma migrate deploy` automatically before starting the new server.
3. Deploy `deskops-worker` on the same commit.
4. Deploy `deskops-web` (rebuilds Vite bundle with `VITE_API_URL` and `VITE_SENTRY_DSN`).
5. Smoke-test:
   - `curl https://<api-url>/ready` → `200 {"status":"ready"}`
   - `https://<api-url>/docs` → Swagger UI loads
   - Sign in on `https://<web-url>/login` for all four sample roles
   - Trigger `POST /api/v1/observability/test-error` as Admin and locate the event in Sentry

---

## 3. Rollback Procedure

### Code Rollback
1. Open Render Dashboard → **Events** on `deskops-api`, `deskops-worker`, and `deskops-web`.
2. Select the last known-good deploy and click **Rollback** (or deploy the previous Git tag via **Manual Deploy**).
3. Revert the faulty commit on `main` via Pull Request so future deploys stay clean.

### Database Migration Safety & Rollback
- All DeskOps migrations are strictly **additive (expand-then-contract)**. Previous releases continue operating safely against newly added nullable columns and tables.
- Never run `prisma migrate reset` or destructive `DROP` statements against staging/production.
- If a migration fails mid-execution: inspect DB state, fix forward with a new migration, or resolve failed migration state with `npx prisma migrate resolve --rolled-back <migration_name>`. For catastrophic data corruption, use Neon/Supabase point-in-time recovery.

---

## 4. Secret Rotation Procedure

Generate new cryptographically random secrets using:
```bash
openssl rand -hex 32
```

| Secret | Rotation Steps & User Impact |
|---|---|
| `JWT_ACCESS_SECRET` | Update in Render Environment on `deskops-api` and redeploy. Existing 15-min access tokens invalidate immediately; signed-in browsers seamlessly rotate via `/api/v1/auth/refresh`. |
| `DATABASE_URL` | Create a new database credential in Neon/Supabase, update `DATABASE_URL` on `deskops-api` and `deskops-worker`, verify `/ready` returns `200`, then revoke the old credential. |
| `REDIS_URL` | Rotate password/token in Upstash, update `deskops-api` and `deskops-worker`, verify `/ready` reports Redis `up`. |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Create replacement API token in R2/AWS IAM, update `deskops-api` and `deskops-worker`, verify presigned upload, revoke old key. |
| `EMAIL_WEBHOOK_SECRET` | Update secret in Render and in inbound mail provider simultaneously. |
| **Emergency full session revocation** | Run `UPDATE "RefreshToken" SET "revokedAt" = NOW() WHERE "revokedAt" IS NULL;` in PostgreSQL to force all users to re-authenticate. |

---

## 5. Worker Restart & Mid-Job Interruption Recovery (NFR-06)

`deskops-worker` handles `SIGTERM` and `SIGINT` gracefully by closing active BullMQ jobs before exiting.

### Demonstrating Mid-Job Interruption Recovery
1. Start the stack (`docker compose up -d`).
2. Stop the worker container abruptly (`docker compose kill worker` or Render → Suspend).
3. Upload an image attachment to a ticket; observe the attachment enters `PROCESSING` and the job waits in Redis queue `attachment-thumbnails`.
4. Restart the worker (`docker compose start worker` or Render → Resume).
5. BullMQ detects any stalled job (`stalledInterval: 15000 ms`, `maxStalledCount: 3`), retries with exponential backoff (5 attempts, 1 s base), and `processThumbnailJob` executes **idempotently** (skipping if already `READY`).
6. Verify the attachment transitions to `READY` with a generated WebP thumbnail and zero duplicates.

---

## 6. Dead-Letter Job Replay Procedure

1. Identify and fix the root cause (e.g., temporary S3 outage or corrupted storage credential).
2. **Via Admin UI:** Sign in as `ORGANIZATION_ADMIN` → navigate to **Audit & Jobs** → inspect failed jobs under **Dead-Letter Queue** → click **Replay**.
3. **Via REST API:**
   ```bash
   curl -X GET https://<api-url>/api/v1/admin/dead-letter \
     -H "Authorization: Bearer <admin-token>"

   curl -X POST https://<api-url>/api/v1/admin/dead-letter/<jobId>/replay \
     -H "Authorization: Bearer <admin-token>"
   ```
4. Verify the job status updates to `REPLAYED`, an audit entry `DEAD_LETTER_REPLAYED` is recorded in `AuditLog`, and the attachment reaches `READY`.

---

## 7. Troubleshooting

| Symptom | Likely Cause | Resolution |
|---|---|---|
| `/ready` returns `503` with `database: down` | Wrong `DATABASE_URL` or Postgres unreachable | Check DB firewall/SSL params (`?sslmode=require` on Neon/Supabase) |
| `/ready` returns `503` with `redis: down` | `REDIS_URL` set to unreachable Redis host | Verify Upstash TLS URL (`rediss://...`) or start local Redis |
| CORS error in browser console | Frontend URL missing from `CLIENT_URL` / `CORS_ALLOWED_ORIGINS` | Add exact origin (scheme + host + port) and restart API |
| Presigned upload fails with `400 Invalid file content` | File magic bytes do not match PNG/JPEG/WEBP/GIF/PDF | Upload an authentic image or PDF; spoofed files are intentionally blocked |
| `400 Technician does not cover the property` | Technician lacks `TechnicianProperty` coverage for ticket's building | Assign property coverage under **Technicians & Users** before assigning ticket |
