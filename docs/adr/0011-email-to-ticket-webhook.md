# ADR 0011: Inbound Email-to-Ticket Mock Webhook & Reply Token Threading (FR-1.05)

- **Status:** Accepted
- **Date:** 2026-12-05
- **Deciders:** DeskOps team
- **Requirements:** FR-1.05, NFR-01, NFR-03

## Context

Residents and external contacts send maintenance requests and replies via email. Free-tier inbound email providers (Postmark/Mailgun) are not always available during Phase 1; the PRD explicitly permits a mock inbound webhook with the same realistic payload structure.

## Decision

1. Expose `POST /api/v1/webhooks/email/inbound` accepting a realistic JSON payload (`messageId`, `to`, `from`, `fromName`, `subject`, `textBody`, optional `organizationId`) with optional shared-secret verification (`x-webhook-secret` via `EMAIL_WEBHOOK_SECRET`).
2. Identify the tenant via plus-addressed recipient (`support+<orgId>@inbound.deskops.local`) or explicit `organizationId` and verify the organization exists.
3. Generate a unique reply token (`TKT-<12 uppercase hex chars>`) on every created ticket and detect `[TKT-...]` tokens in inbound email subjects.
4. Enforce idempotency using `EmailIngestionLog` with unique `(organizationId, messageId)` inside a database transaction so retried webhook deliveries return `deduplicated: true` without creating duplicate tickets or comments.
5. Scope token lookups strictly by `{ organizationId, replyToken }`. Unknown, malformed, or cross-tenant tokens never touch another tenant's ticket and instead safely create an isolated ticket within the sender's organization.

## Consequences

- Swapping in Postmark or Mailgun later requires only a thin field-mapping adapter before `processInboundEmail`.
- Duplicate webhook deliveries and cross-tenant reply-token injection attempts are safely prevented and covered by automated tests.
