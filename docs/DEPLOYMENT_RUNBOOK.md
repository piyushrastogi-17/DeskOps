# DeskOps — Production Deployment & Operations Runbook

**Deliverable:** D-1.8 (NFR-06, NFR-11)  
**Target Architecture:** Render Static Site + Render Web Service + Render PostgreSQL + Upstash Redis + Cloudflare R2

---

## 1. Verified Production Architecture & Cost Summary

| Component | Provider | Tier & Estimated Cost | Limits & Persistence Notes |
|---|---|---|---|
| **Frontend** | Render Static Site (`deskops-web`) | **Free (\$0/mo)** | Global CDN, managed HTTPS, SPA rewrite `/* -> /index.html` |
| **Backend API + Socket.io + Embedded BullMQ Worker** | Render Web Service (`deskops-api`) | **Free (\$0/mo)** *(or Starter \$7/mo for always-on)* | Free tier sleeps after 15 min idle (~50 s cold start); `ENABLE_EMBEDDED_WORKER=true` runs BullMQ inside API process so no paid worker is required |
| **PostgreSQL** | Render PostgreSQL (`deskops-db`) | **Free (\$0/mo)** *(or Basic \$6/mo; alternative: Neon Free \$0/mo)* | Render Free Postgres expires after 30 days (1 GB storage); upgrade to Basic (\$6/mo) or point `DATABASE_URL` to Neon Free for permanent retention |
| **Redis (BullMQ)** | Upstash Redis | **Free (\$0/mo)** | Permanent free tier: 250 MB RAM, 500k commands/mo, TLS (`rediss://`), persistent |
| **Attachment Storage** | Cloudflare R2 (S3-compatible) | **Free (\$0/mo)** | Permanent free tier: 10 GB storage, 1M writes/mo, 10M reads/mo, \$0 egress |
| **Dedicated Worker (Optional Scale-Up)** | Render Background Worker | **Starter \$7/mo** (no Free tier) | Only needed when scaling out (`ENABLE_EMBEDDED_WORKER=false`) |

**Baseline Monthly Cost:** **\$0 / month** on Free tiers (or **\$13 / month** for always-on Starter API + persistent Render Basic Postgres; **\$20 / month** with a dedicated Starter Worker).

---

## 2. One-Click Blueprint Deployment on Render (`render.yaml`)

1. **Create Upstash Redis** (same/nearest region to Render `singapore`, e.g. `ap-southeast-1`):
   - Copy the TLS connection URL (`rediss://default:<token>@<host>:6379`).
2. **Create Cloudflare R2 Bucket** (`deskops-attachments`):
   - Create an R2 API Token (Object Read & Write) and record `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
   - Configure R2 Bucket CORS to allow browser presigned `PUT` uploads from your frontend origin:
     ```json
     [
       {
         "AllowedOrigins": ["https://deskops-web.onrender.com"],
         "AllowedMethods": ["GET", "PUT", "HEAD"],
         "AllowedHeaders": ["*"],
         "ExposeHeaders": ["ETag"],
         "MaxAgeSeconds": 3600
       }
     ]
     ```
3. **Deploy Render Blueprint:**
   - Open [Render Dashboard](https://dashboard.render.com) → **New +** → **Blueprint** → select `piyushrastogi-17/DeskOps` (branch `main` or `Piyush-Rastogi`).
   - Render detects [render.yaml](../render.yaml) and provisions:
     - `deskops-db` (Render PostgreSQL in `singapore`, auto-wired to `DATABASE_URL`)
     - `deskops-api` (Node 22 Web Service, build `npm ci && npx prisma generate && npm run build`, start `npm run start:prod` which runs `npx prisma migrate deploy && node dist/server.js`, health check `/ready`)
     - `deskops-web` (Static Site, build `npm ci && npm run build`, publish `dist`, SPA rewrite `/* -> /index.html`, security headers)
4. **Set Production Environment Variables in Render Dashboard** (variable names only — never commit secrets):
   - On `deskops-api`:
     - `REDIS_URL` (Upstash `rediss://...` URL)
     - `CLIENT_URL` (`https://<your-deskops-web>.onrender.com`)
     - `CORS_ALLOWED_ORIGINS` (`https://<your-deskops-web>.onrender.com`)
     - `API_PUBLIC_URL` (`https://<your-deskops-api>.onrender.com`)
     - `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`
     - `EMAIL_WEBHOOK_SECRET` (optional random hex secret)
     - `SENTRY_DSN` (optional Sentry Node DSN)
     - *(Auto-configured by `render.yaml`: `NODE_ENV=production`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `COOKIE_SAME_SITE=none`, `ENABLE_EMBEDDED_WORKER=true`, `STORAGE_PROVIDER=s3`)*
   - On `deskops-web`:
     - `VITE_API_URL` (`https://<your-deskops-api>.onrender.com`)
     - `VITE_SOCKET_URL` (optional; defaults to `VITE_API_URL`)
     - `VITE_SENTRY_DSN` (optional Sentry React DSN)
   - Trigger a manual rebuild of `deskops-web` after setting `VITE_API_URL` (Vite bakes `VITE_*` variables at build time).

---

## 3. Automated Live Production Verification

Run the production smoke test against your live Render URLs (creates isolated synthetic test tenants, never touches real customer data):

```bash
API_URL=https://<your-deskops-api>.onrender.com \
WEB_URL=https://<your-deskops-web>.onrender.com \
node Backend/scripts/smoke-test-prod.mjs
```

Optional: seed labelled Haldora Suites sample logins from Render Shell on `deskops-api`:
```bash
npm run seed
```

---

## 4. CI/CD Deployment Protection (`.github/workflows/ci.yml`)

GitHub Actions executes 5 required checks on every push/PR:
1. `secret-scan` (Gitleaks full-history scan)
2. `backend` (Postgres 16 + Redis 7 + Prisma migrate + TypeScript + Build + 109 Vitest tests with V8 coverage)
3. `frontend` (Oxlint + TypeScript + Vite production build)
4. `docker` (`Backend/Dockerfile` + `Frontend/Dockerfile` build verification)
5. `e2e` (Playwright Chromium full lifecycle journey)

To gate Render deploys on passing CI, turn off Auto-Deploy in Render and add Render Deploy Hook URLs as GitHub Repository Secrets: `RENDER_API_DEPLOY_HOOK` and `RENDER_WEB_DEPLOY_HOOK`.

---

## 5. Rollback, Secret Rotation & Dead-Letter Replay

- **Code Rollback:** Render Dashboard → Service → **Events** → **Rollback** to the last healthy deploy, then `git revert <sha>` on `main`.
- **Database Safety:** All migrations are additive; never run `prisma migrate reset` in production.
- **Secret Rotation:** Generate with `openssl rand -hex 32`, update in Render Environment, redeploy, and verify `/ready`. Emergency session revocation: `UPDATE "RefreshToken" SET "revokedAt" = NOW() WHERE "revokedAt" IS NULL;`.
- **Worker Interruption & DLQ Replay:** BullMQ automatically recovers stalled jobs on restart (`stalledInterval: 15000 ms`) with 5 exponential backoff retries. Permanently failed jobs appear in Admin UI (**Audit & Jobs** → **Dead-Letter Queue**) with one-click **Replay** (`POST /api/v1/admin/dead-letter/:jobId/replay`).
