# ADR 0003: Short-lived JWT access tokens with rotating refresh tokens

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** DeskOps team
- **Requirements:** NFR-07, ADR 0002

## Context

NFR-07 requires hashed passwords (argon2 or bcrypt) and refresh-token rotation. The
access token must also carry the tenant (ADR 0002) and role, so every request can be
scoped and permission-checked without a database lookup.

## Options considered

1. **Server-side sessions in Redis.** Easy to revoke. Cons: Redis on every request;
   Redis is not set up yet.
2. **Long-lived JWT only.** Simple. Cons: cannot be revoked; fails "rotation".
3. **Short-lived JWT access token + opaque refresh token stored hashed in Postgres,
   rotated on every use.**

## Decision

Option 3:

- **Passwords:** `bcryptjs`, cost 12.
- **Access token:** JWT signed with `JWT_ACCESS_SECRET`, 15 minutes by default,
  payload `sub` (user ID), `organizationId`, `role`. Sent as `Authorization: Bearer`.
- **Refresh token:** 64 random bytes, stored only as a SHA-256 hash in `RefreshToken`,
  7 days. Sent as an `httpOnly`, `sameSite=strict` cookie limited to `/api/v1/auth`
  (`secure` in production).
- **Rotation:** `/auth/refresh` revokes the old row with a conditional update
  (`revokedAt: null`) and issues a new one in the same transaction, so a token can be
  used only once even under parallel requests.
- **Logout** revokes the presented refresh token.

## Consequences

- Stolen access tokens expire in 15 minutes; a stolen refresh token works once.
- Deactivating a user (`isActive = false`) blocks refresh, but an issued access token
  stays valid until it expires.
- Follow-ups:
  - **Reuse detection:** when a revoked token is presented, revoke all of that user's
    tokens.
  - `JWT_REFRESH_SECRET` is required by `env.ts` but unused, because refresh tokens are
    opaque. Remove it or document why it stays.
  - Login asks for an organisation UUID, which users cannot know. Planned change: log in
    by organisation slug.
  - Rate-limit `/auth/login` and `/auth/refresh` (NFR-07).
