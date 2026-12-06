import request from "supertest";
import sharp from "sharp";
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import app from "../../app";
import prisma from "../../config/database";
import { recordDeadLetterJob, THUMBNAIL_QUEUE_NAME } from "../../queues/thumbnail.queue";

describe("FR-1.04 Attachments, magic-byte validation, thumbnails & NFR-06 DLQ", () => {
  const organizationIds: string[] = [];
  const password = "TestPassword123";

  let orgAId: string;
  let orgAToken: string;
  let orgAResidentToken: string;
  let orgATicketId: string;

  let orgBId: string;
  let orgBToken: string;

  async function registerOrg(label: string) {
    const unique = crypto.randomUUID();
    const email = `${label.toLowerCase()}-${unique}@test.com`;
    const reg = await request(app).post("/api/v1/auth/register").send({
      organizationName: `${label} ${unique}`,
      name: `${label} Admin`,
      email,
      password,
    });
    expect(reg.status).toBe(201);
    const organizationId = reg.body.data.user.organizationId as string;
    organizationIds.push(organizationId);

    const login = await request(app).post("/api/v1/auth/login").send({
      organizationId,
      email,
      password,
    });
    expect(login.status).toBe(200);
    return { organizationId, token: login.body.data.accessToken as string };
  }

  beforeAll(async () => {
    const orgA = await registerOrg("AttachOrgA");
    orgAId = orgA.organizationId;
    orgAToken = orgA.token;

    const orgB = await registerOrg("AttachOrgB");
    orgBId = orgB.organizationId;
    orgBToken = orgB.token;

    const passwordHash = await bcrypt.hash(password, 10);
    const resident = await prisma.user.create({
      data: {
        organizationId: orgAId,
        name: "Resident Uploader",
        email: `res-att-${crypto.randomUUID()}@test.com`,
        passwordHash,
        role: UserRole.RESIDENT,
      },
    });
    const resLogin = await request(app).post("/api/v1/auth/login").send({
      organizationId: orgAId,
      email: resident.email,
      password,
    });
    orgAResidentToken = resLogin.body.data.accessToken;

    const ticket = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${orgAResidentToken}`)
      .send({
        title: "Broken balcony door",
        description: "Attaching photo and invoice PDF.",
      });
    expect(ticket.status).toBe(201);
    orgATicketId = ticket.body.data.id;
  });

  afterAll(async () => {
    for (const organizationId of organizationIds) {
      await prisma.deadLetterJob.deleteMany({ where: { organizationId } });
      await prisma.auditLog.deleteMany({ where: { organizationId } });
      await prisma.attachment.deleteMany({ where: { organizationId } });
      await prisma.comment.deleteMany({ where: { organizationId } });
      await prisma.watcher.deleteMany({ where: { organizationId } });
      await prisma.ticketEvent.deleteMany({ where: { organizationId } });
      await prisma.ticket.deleteMany({ where: { organizationId } });
      await prisma.refreshToken.deleteMany({ where: { organizationId } });
      await prisma.user.deleteMany({ where: { organizationId } });
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
  });

  function extractLocalPath(url: string): string {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  }

  it("completes presigned PNG upload, validates magic bytes, generates thumbnail and serves download", async () => {
    const pngBuffer = await sharp({
      create: {
        width: 400,
        height: 300,
        channels: 3,
        background: { r: 24, g: 112, b: 205 },
      },
    })
      .png()
      .toBuffer();

    const presign = await request(app)
      .post(`/api/v1/tickets/${orgATicketId}/attachments/presign`)
      .set("Authorization", `Bearer ${orgAResidentToken}`)
      .send({
        fileName: "../../leak-photo.png",
        contentType: "image/png",
        sizeBytes: pngBuffer.length,
      });

    expect(presign.status).toBe(201);
    const { attachment, uploadUrl } = presign.body.data;
    expect(attachment.originalFileName).toBe("leak-photo.png");
    expect(attachment.status).toBe("PENDING");

    // Upload binary to presigned URL
    const uploadRes = await request(app)
      .put(extractLocalPath(uploadUrl))
      .set("Content-Type", "image/png")
      .send(pngBuffer);
    expect(uploadRes.status).toBe(200);

    // Complete upload (runs server-side magic-byte check + thumbnail generation)
    const completeRes = await request(app)
      .post(`/api/v1/tickets/${orgATicketId}/attachments/${attachment.id}/complete`)
      .set("Authorization", `Bearer ${orgAResidentToken}`);

    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.status).toBe("READY");
    expect(completeRes.body.data.contentType).toBe("image/png");
    expect(completeRes.body.data.thumbnailKey).toBeTruthy();
    expect(completeRes.body.data.thumbnailUrl).toBeTruthy();
    expect(completeRes.body.data.downloadUrl).toBeTruthy();

    // Verify thumbnail is downloadable and valid WebP
    const thumbDownload = await request(app).get(
      extractLocalPath(completeRes.body.data.thumbnailUrl),
    );
    expect(thumbDownload.status).toBe(200);
    expect(thumbDownload.headers["content-type"]).toContain("image/webp");

    // Resident cannot delete attachment (admin only -> 403)
    const residentDelete = await request(app)
      .delete(`/api/v1/tickets/${orgATicketId}/attachments/${attachment.id}`)
      .set("Authorization", `Bearer ${orgAResidentToken}`);
    expect(residentDelete.status).toBe(403);

    // Cross-tenant access returns 404
    const crossList = await request(app)
      .get(`/api/v1/tickets/${orgATicketId}/attachments`)
      .set("Authorization", `Bearer ${orgBToken}`);
    expect(crossList.status).toBe(404);

    const crossDownload = await request(app)
      .get(`/api/v1/tickets/${orgATicketId}/attachments/${attachment.id}/download`)
      .set("Authorization", `Bearer ${orgBToken}`);
    expect(crossDownload.status).toBe(404);

    // Admin can delete attachment and it is recorded in the audit trail
    const adminDelete = await request(app)
      .delete(`/api/v1/tickets/${orgATicketId}/attachments/${attachment.id}`)
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(adminDelete.status).toBe(200);

    const deleteAudit = await prisma.auditLog.findFirst({
      where: {
        organizationId: orgAId,
        entity: "Attachment",
        entityId: attachment.id,
        action: "ATTACHMENT_DELETED",
      },
    });
    expect(deleteAudit).not.toBeNull();
  });

  it("supports valid PDF upload and rejects spoofed files disguised as PNG", async () => {
    const pdfBuffer = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n");

    const pdfPresign = await request(app)
      .post(`/api/v1/tickets/${orgATicketId}/attachments/presign`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({
        fileName: "report.pdf",
        contentType: "application/pdf",
        sizeBytes: pdfBuffer.length,
      });
    expect(pdfPresign.status).toBe(201);

    await request(app)
      .put(extractLocalPath(pdfPresign.body.data.uploadUrl))
      .set("Content-Type", "application/pdf")
      .send(pdfBuffer);

    const pdfComplete = await request(app)
      .post(
        `/api/v1/tickets/${orgATicketId}/attachments/${pdfPresign.body.data.attachment.id}/complete`,
      )
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(pdfComplete.status).toBe(200);
    expect(pdfComplete.body.data.status).toBe("READY");
    expect(pdfComplete.body.data.contentType).toBe("application/pdf");

    // Spoofed executable/script disguised as image/png
    const spoofedBuffer = Buffer.from("<script>alert('xss')</script>");
    const spoofPresign = await request(app)
      .post(`/api/v1/tickets/${orgATicketId}/attachments/presign`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({
        fileName: "malware.png",
        contentType: "image/png",
        sizeBytes: spoofedBuffer.length,
      });
    expect(spoofPresign.status).toBe(201);

    await request(app)
      .put(extractLocalPath(spoofPresign.body.data.uploadUrl))
      .set("Content-Type", "image/png")
      .send(spoofedBuffer);

    const spoofComplete = await request(app)
      .post(
        `/api/v1/tickets/${orgATicketId}/attachments/${spoofPresign.body.data.attachment.id}/complete`,
      )
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(spoofComplete.status).toBe(400);
    expect(spoofComplete.body.error.message).toContain("Invalid file content");

    // Oversized file rejected at presign
    const tooLarge = await request(app)
      .post(`/api/v1/tickets/${orgATicketId}/attachments/presign`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({
        fileName: "huge.png",
        contentType: "image/png",
        sizeBytes: 999_999_999,
      });
    expect(tooLarge.status).toBe(400);
  });

  it("exposes dead-letter jobs only to Organization Admin and supports replay", async () => {
    const dlqRecord = await recordDeadLetterJob({
      organizationId: orgAId,
      queueName: THUMBNAIL_QUEUE_NAME,
      jobId: `test-dlq-${crypto.randomUUID()}`,
      jobName: "generate-thumbnail",
      payload: {
        organizationId: orgAId,
        ticketId: orgATicketId,
        attachmentId: crypto.randomUUID(),
        storageKey: "tenants/missing/key.png",
      },
      errorMessage: "Simulated worker failure",
      attemptsMade: 5,
    });

    // Resident denied DLQ access (403)
    const denied = await request(app)
      .get("/api/v1/admin/dead-letter")
      .set("Authorization", `Bearer ${orgAResidentToken}`);
    expect(denied.status).toBe(403);

    // Admin sees DLQ job
    const listRes = await request(app)
      .get("/api/v1/admin/dead-letter")
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.some((j: { id: string }) => j.id === dlqRecord.id)).toBe(true);

    // Org B admin cannot see or replay Org A's DLQ job (404)
    const crossReplay = await request(app)
      .post(`/api/v1/admin/dead-letter/${dlqRecord.id}/replay`)
      .set("Authorization", `Bearer ${orgBToken}`);
    expect(crossReplay.status).toBe(404);

    // Org A admin replays DLQ job
    const replayRes = await request(app)
      .post(`/api/v1/admin/dead-letter/${dlqRecord.id}/replay`)
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.status).toBe("REPLAYED");
  });
});
