# ADR 0010: Presigned Attachments with Server-Side Signature Checks & BullMQ Thumbnail Worker (FR-1.04)

- **Status:** Accepted
- **Date:** 2026-12-05
- **Deciders:** DeskOps team
- **Requirements:** FR-1.04, NFR-01, NFR-06, NFR-07

## Context

Residents and staff need to attach images and PDFs to tickets without exposing storage credentials, trusting browser-provided MIME types/filenames, or blocking HTTP request threads with image resizing.

## Decision

1. **Two-step presigned upload flow:**
   - `POST /api/v1/tickets/:ticketId/attachments/presign` verifies tenant/role access, validates requested size (default configurable limit: 10 MB via `ATTACHMENT_MAX_BYTES`) and allowed MIME types, creates a `PENDING` `Attachment` row with a UUID-prefixed tenant-scoped storage key (`tenants/<orgId>/tickets/<ticketId>/<attachmentId><ext>`), and returns a short-lived presigned `PUT` URL.
   - `POST /api/v1/tickets/:ticketId/attachments/:attachmentId/complete` reads the uploaded bytes from private storage, verifies actual size and **magic-byte file signatures** (`PNG`, `JPEG`, `WEBP`, `GIF`, `PDF`), deletes and rejects spoofed files with 400, marks PDFs `READY`, and enqueues image thumbnail generation.
2. **S3-compatible storage with safe local fallback:** `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` support Cloudflare R2 and AWS S3 in staging/production (`STORAGE_PROVIDER=s3`). When S3 credentials are not configured locally, HMAC-SHA256 signed local upload/download URLs provide the exact same presigned contract without exposing raw directories.
3. **BullMQ thumbnail worker (`sharp`):** `attachment-thumbnails` queue retries 5 times with exponential backoff (starting at 1 s). Permanent failures mark the attachment `FAILED`, push to BullMQ `dead-letter`, and persist a tenant-scoped `DeadLetterJob` row for Admin inspection and one-click replay (`/api/v1/admin/dead-letter`). Thumbnail processing is idempotent (skips if `thumbnailKey` already exists and status is `READY`).

## Consequences

- Browser MIME spoofing and path traversal filenames are neutralized server-side.
- Worker crashes mid-job are automatically recovered by BullMQ stall detection and idempotent reprocessing.
- Thumbnail dimensions (`320x320` WebP) and max file size (`10 MB`) are configurable via environment variables.
