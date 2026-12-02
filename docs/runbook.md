# DeskOps Runbook

How to run, deploy, roll back and repair DeskOps (PRD deliverable D-1.8, NFR-11). Every
procedure ends with a **Verify** step: an operation is not done until it is verified.

> **Status legend.** ✅ works today · 🚧 written against the planned design, confirm the
> exact clicks and commands when the feature is built, then remove the 🚧.

| Section | Status |
|---|---|
| [1. System overview](#1-system-overview) | ✅ |
| [2. Run locally](#2-run-locally) | ✅ |
| [3. Deploy](#3-deploy) | 🚧 Render is not set up yet |
| [4. Roll back](#4-roll-back) | 🚧 depends on Render |
| [5. Rotate a secret](#5-rotate-a-secret) | ✅ local · 🚧 Render steps |
| [6. Replay a failed job](#6-replay-a-failed-job) | 🚧 BullMQ worker not built yet |
| [7. Troubleshooting](#7-troubleshooting) | ✅ |

---

## 1. System overview

| Part | Technology | Local address | Hosted (planned) |
|---|---|---|---|
| Frontend | React 18 + Vite, served by nginx in Docker | http://localhost:5173 (dev) · http://localhost:3000 (Docker) | Render static site |
| Backend API | Node.js 22, Express 5, Prisma | http://localhost:5050 (dev) · http://localhost:5000 (Docker) | Render web service |
| Database | PostgreSQL 16 | `localhost:5432` (Homebrew) · `localhost:5433` (Docker) | Neon or Supabase (free tier) |
| Queue and cache | Redis + BullMQ | not set up yet | Upstash 🚧 |
| Worker | BullMQ worker (thumbnails, email) | not built yet | Render background worker 🚧 |

**Health check:** `GET /api/v1/health` returns
`{"success":true,"message":"DeskOps backend is running!"}`. A `/ready` endpoint that
also checks the database and Redis is required by NFR-06 and not built yet.

### Environment variables

The backend reads these in `Backend/src/config/env.ts`. It refuses to start if a
required one is missing.

| Variable | Required | Default | What it is | Who rotates it |
|---|---|---|---|---|
| `DATABASE_URL` | yes | none | Postgres connection string, including the user | Delivery owner |
| `JWT_ACCESS_SECRET` | yes | none | Signs access tokens (ADR 0003) | Security owner |
| `JWT_REFRESH_SECRET` | yes | none | Required but currently unused (refresh tokens are random, not JWTs) | Security owner |
| `PORT` | no | `5000` | API port. Use `5050` on a Mac (see §7) | n/a |
| `NODE_ENV` | no | `development` | `production` turns on secure cookies | n/a |
| `CLIENT_URL` | no | `http://localhost:5173` | The one origin allowed by CORS | n/a |
| `ACCESS_TOKEN_EXPIRES_IN` | no | `15m` | Access-token lifetime | n/a |
| `REFRESH_TOKEN_EXPIRES_IN` | no | `7d` | Refresh-token lifetime, in days | n/a |

The frontend has one, set at **build time**: `VITE_API_URL`, the backend's base URL.

**Rules:** never commit a `.env` file (`.gitignore` blocks `.env` and `.env.*`). Real
values live only in your local `.env` files and in the Render dashboard. Generate every
secret with:

```bash
openssl rand -hex 32
```

---

## 2. Run locally

Pick **A** for day-to-day coding (live reload) or **B** to run what Render will run.

### A. Without Docker (Homebrew Postgres)

1. Install and start Postgres, then create the database:

   ```bash
   brew install postgresql@16
   brew services start postgresql@16
   createdb deskops_db
   ```

2. Create `Backend/.env`. **The user name in `DATABASE_URL` is required**: on a Mac it
   is your login name (`whoami`). Without it Prisma fails with `P1010`.

   ```bash
   cd Backend
   cat > .env <<EOF
   DATABASE_URL=postgresql://$(whoami)@localhost:5432/deskops_db?schema=public
   CLIENT_URL=http://localhost:5173
   PORT=5050
   JWT_ACCESS_SECRET=$(openssl rand -hex 32)
   JWT_REFRESH_SECRET=$(openssl rand -hex 32)
   EOF
   ```

3. Install, apply migrations and start the API:

   ```bash
   npm install
   npx prisma migrate deploy
   npx prisma generate
   npm run dev
   ```

4. In a second terminal, start the frontend:

   ```bash
   cd Frontend
   echo "VITE_API_URL=http://localhost:5050" > .env
   npm install
   npm run dev
   ```

5. **Verify:**
   - `curl http://localhost:5050/api/v1/health` returns `"success":true`.
   - http://localhost:5173/status shows "DeskOps backend is running!" in green, and
     http://localhost:5173 opens the sign-in page.

Use `npx prisma migrate dev --name <change>` only when **you** change
`schema.prisma` and need a new migration. To apply existing migrations, use
`migrate deploy`.

### B. With Docker Compose

1. Install Docker Desktop and wait until it reports it is running.
2. Create `.env.docker` in the repo root. The database names must match
   `docker-compose.yml`:

   ```bash
   cat > .env.docker <<EOF
   POSTGRES_USER=deskops
   POSTGRES_PASSWORD=deskops_local_only
   POSTGRES_DB=deskops_db
   NODE_ENV=development
   JWT_ACCESS_SECRET=$(openssl rand -hex 32)
   JWT_REFRESH_SECRET=$(openssl rand -hex 32)
   EOF
   ```

3. Build and start, then apply migrations. The backend container does **not** run
   migrations by itself:

   ```bash
   docker compose up -d --build
   docker compose exec backend npx prisma migrate deploy
   ```

4. **Verify:**
   - `docker compose ps` shows `db` as healthy.
   - http://localhost:3000 shows the backend as connected.

5. Stop with `docker compose down`. Add `-v` to also delete the database volume.

> **Mac users:** Compose publishes the API on port 5000, which the AirPlay Receiver
> also uses. If http://localhost:5000 answers with an empty page, see §7.

### Create a first user

There is no sign-up screen yet. Register an organisation and its admin through the API:

```bash
curl -X POST http://localhost:5050/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"organizationName":"Haldora Suites (sample)","name":"Sample Admin","email":"admin@sample.local","password":"Password123!"}'
```

Keep the returned `organizationId`: login currently requires it. Then log in:

```bash
curl -X POST http://localhost:5050/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"organizationId":"<organizationId>","email":"admin@sample.local","password":"Password123!"}'
```

Use only labelled sample data locally and on staging. Production data is never copied
to development (PRD §8).

---

## 3. Deploy

🚧 **Render is not set up yet.** This is the target procedure; confirm each click when
the services exist, and record the service names here.

### Release order (every deploy)

1. **CI is green** on the commit you are deploying (GitHub Actions, "DeskOps CI").
2. **Migrations first:** the database must accept both the old and the new code (see
   §4, "Safe migrations"), so run migrations **before** the new code starts.
3. **Backend, then frontend.** The frontend calls the API, so the API must be ready first.
4. **Verify** (below).

### First-time setup on Render 🚧

| Render service | Type | Root directory | Build command | Start command |
|---|---|---|---|---|
| `deskops-api-<env>` | Web service (Node 22) | `Backend` | `npm ci && npx prisma generate && npm run build` | `npm start` |
| `deskops-web-<env>` | Static site | `Frontend` | `npm ci && npm run build` | publish `dist` |

Steps:

- Set **Pre-deploy command** on the API to `npx prisma migrate deploy`, so migrations
  run on every deploy before the new code starts.
- Set the API's environment variables from §1, with `NODE_ENV=production` and
  `CLIENT_URL` set to the frontend's Render URL.
- Set the frontend's `VITE_API_URL` to the API's Render URL. It is baked in at build
  time, so changing it needs a frontend redeploy.
- Set the API **Health check path** to `/api/v1/health`.
- Add a rewrite rule on the static site: `/*` to `/index.html`, so React Router deep
  links do not return 404.

### Normal deploy

1. Merge the pull request into the main branch (`Piyush-Rastogi`) after CI passes and a
   teammate approves.
2. Staging deploys automatically from the main branch 🚧. Check it.
3. For a release:
   - Tag it: `git tag v1.0.0 && git push origin v1.0.0`.
   - Deploy that commit to production from the Render dashboard (**Manual Deploy** →
     **Deploy a specific commit**).
4. Add the release to `CHANGELOG.md` and the release notes.

### Verify

- `curl https://<api-url>/api/v1/health` returns `"success":true`.
- Render's deploy log shows `All migrations have been successfully applied.`
- Log in with each role's test account (D-1.2) and open the ticket list.
- No new errors in Sentry 🚧 (NFR-08).

---

## 4. Roll back

### Decide

Roll back when a deploy breaks login, ticket creation or the ticket list, or raises a
burst of 5xx errors. Roll back first, investigate after. Then write a post-mortem
(PRD §8): what broke, impact, root cause, fix, prevention.

### Roll back the code 🚧

1. On the Render service, open **Events**, find the last good deploy and choose
   **Rollback**. Do this for the API and the frontend if both changed.
2. Or redeploy the previous tag: **Manual Deploy** → **Deploy a specific commit** →
   pick the commit of the previous tag (`git rev-list -n 1 v0.x.y`).
3. To stop the bad commit being auto-deployed again, revert it on the main branch:
   `git revert <sha>`, through a pull request.

### Roll back the database

Prisma has **no automatic down migrations**, so you cannot rewind a migration with one
command. Avoid needing to:

**Safe migrations (expand, then contract):**

1. **Expand** in release N: only add columns, tables or indexes. New columns are
   nullable or have a default. The old code keeps working.
2. **Contract** in release N+1, once N is stable: remove or rename what is no longer used.

If a migration still has to be undone:

1. Write a new migration that reverses it:
   `npx prisma migrate dev --name revert_<change>`. Test it locally, then deploy it like
   any change.
2. If the migration failed halfway, mark it rolled back after fixing the database by hand:
   `npx prisma migrate resolve --rolled-back <migration_name>`.
3. **Last resort, data loss:** restore the database from the provider's point-in-time
   restore (Neon branch restore or Supabase backups). Anything written after the
   restore point is lost. Get the team's agreement first.

### Verify

- The health check passes.
- `npx prisma migrate status` (run with the production `DATABASE_URL`) says the
  database is up to date with the deployed code.
- The bad behaviour is gone.

---

## 5. Rotate a secret

Rotate on a schedule, when someone with access leaves, and **immediately** if a secret
may have leaked (committed to Git, pasted in chat, shown in a screenshot). For a leak,
rotate first and clean up afterwards.

### `JWT_ACCESS_SECRET`

**Effect:** every access token becomes invalid at once. Users stay signed in: the app
gets a new access token through `/api/v1/auth/refresh`, because refresh tokens do not
use this secret (ADR 0003).

1. Generate a new value: `openssl rand -hex 32`.
2. Replace it:
   - locally in `Backend/.env`;
   - on Render 🚧: API service → **Environment** → edit → **Save, rebuild and deploy**.
3. **Verify:** log in, then call `GET /api/v1/auth/me` with the new access token. A
   request with an old token returns 401.

### `DATABASE_URL` (database password)

1. In Neon or Supabase, create a new password for the database user (or a new user).
2. Update `DATABASE_URL` on Render 🚧 and redeploy the API (and the worker, once it exists).
3. Once the new deploy is healthy, revoke the old password or user.
4. **Verify:** the health check passes, and the ticket list loads (it reads the database).

### `JWT_REFRESH_SECRET`

Currently unused by the code, so rotating it has no effect on users. Rotate it anyway
when rotating the others, until it is removed (ADR 0003 follow-up).

### If a secret leaked: also sign everyone out

Revoke every refresh token. Every user must log in again.

```sql
UPDATE "RefreshToken" SET "revokedAt" = NOW() WHERE "revokedAt" IS NULL;
```

Run it locally with `psql -d deskops_db -c '...'`, or in the provider's SQL console for
staging and production.

Then:

1. Remove the secret from Git history if it was committed. Rotating it is still required,
   because forks and clones keep the old history.
2. Check GitHub's secret-scanning alerts for the repository.
3. Record what happened in a post-mortem.

### Verify

- An old refresh token returns 401 on `/api/v1/auth/refresh`.
- A fresh login works.

---

## 6. Replay a failed job

🚧 **The BullMQ worker, Redis and the dead-letter queue are not built yet.** This
section is the design NFR-06 requires. Confirm every name, URL and command when the
worker is built, and practise it before the release review: **the reviewer stops the
worker mid-job during the demo, and it must recover.**

### How failures are handled (target design)

| Step | Behaviour |
|---|---|
| Retry | Each job (thumbnail, email-to-ticket) retries with exponential backoff, for example 5 attempts starting at 1 s |
| Dead letter | After the last attempt the job is moved to a `dead-letter` queue with its data and error |
| Crash | If the worker dies mid-job, BullMQ marks the job as stalled and another worker (or the restarted one) picks it up |
| Idempotent | Jobs must be safe to run twice (for example, check the thumbnail exists before writing it) |

### Replay from the admin view 🚧

Only the **Org Admin** may do this (permission matrix §4.5). Replaying can re-send
emails or re-process files.

1. Fix the cause first (bad file, provider down, bug), or the replay will fail again.
2. Admin → **Failed jobs**. Open the job and read its error and attempt count.
3. Choose **Replay**. The job goes back to its original queue with attempts reset.
4. **Verify:** the job shows as completed, and the result exists (thumbnail visible, or
   ticket created from the email).

### Replay from the command line 🚧

When the admin view is unavailable, use a script with access to Redis (`REDIS_URL`).
The script name below is a placeholder until it is written:

```bash
cd Backend
npx tsx scripts/replay-dead-letter.ts --job <jobId>   # one job
npx tsx scripts/replay-dead-letter.ts --all           # every dead-lettered job
```

### Worker stopped mid-job (demo scenario) 🚧

1. Stop the worker: Render → worker service → **Suspend**, or `Ctrl+C` locally.
2. Jobs keep arriving and wait in the queue; any job that was running becomes stalled.
3. Start the worker again.
4. **Verify:** waiting and stalled jobs complete, and nothing new appears in the
   dead-letter queue.

---

## 7. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Error: P1010: User was denied access` on `prisma migrate` | `DATABASE_URL` has no user name | Use `postgresql://<user>@localhost:5432/deskops_db?schema=public`; on a Mac the user is `whoami` |
| `localhost:5000` answers with an empty page, or the frontend says it cannot reach the backend | macOS **AirPlay Receiver** listens on port 5000 | Set `PORT=5050` in `Backend/.env` and `VITE_API_URL=http://localhost:5050` in `Frontend/.env`. Or turn off System Settings → General → AirDrop & Handoff → AirPlay Receiver |
| Backend exits with `Missing required environment variable: …` | A required variable is missing | Add it to `.env` (see §1) |
| Browser shows a CORS error | `CLIENT_URL` does not match the frontend's address exactly | Set `CLIENT_URL` to the frontend origin, including the port, and restart the API |
| `! Unknown command "skills"` during `npm install` | The `postinstall` script calls a Prisma command that does not exist; the `exit 0` fallback stops it failing the install | Harmless. Remove the `postinstall` script from `Backend/package.json` |
| `@prisma/client did not initialize yet` | Prisma's install scripts were skipped (npm `allowScripts` warning) | Run `npx prisma generate` |
| Docker `backend` starts but every request fails with a database error | Migrations were not applied | `docker compose exec backend npx prisma migrate deploy` |
| `npx prisma migrate dev` asks for a migration name | `schema.prisma` differs from the migrations | Only create a migration if you changed the schema on purpose; otherwise use `migrate deploy` |
