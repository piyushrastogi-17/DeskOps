import request from "supertest";
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import app from "../../app";
import prisma from "../../config/database";

describe("NFR-04/06/08/09 & CR-1 guards (OpenAPI, pagination, idempotency, health/ready, audit)", () => {
  const organizationIds: string[] = [];
  const password = "TestPassword123";

  let orgAId: string;
  let orgAToken: string;
  let orgAResidentToken: string;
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
    const orgA = await registerOrg("NfrOrgA");
    orgAId = orgA.organizationId;
    orgAToken = orgA.token;

    const orgB = await registerOrg("NfrOrgB");
    orgBToken = orgB.token;

    const passwordHash = await bcrypt.hash(password, 10);
    const resident = await prisma.user.create({
      data: {
        organizationId: orgAId,
        name: "NFR Resident",
        email: `nfr-res-${crypto.randomUUID()}@test.com`,
        passwordHash,
        role: UserRole.RESIDENT,
      },
    });
    const loginRes = await request(app).post("/api/v1/auth/login").send({
      organizationId: orgAId,
      email: resident.email,
      password,
    });
    orgAResidentToken = loginRes.body.data.accessToken;
  });

  afterAll(async () => {
    for (const organizationId of organizationIds) {
      await prisma.idempotencyKey.deleteMany({ where: { organizationId } });
      await prisma.auditLog.deleteMany({ where: { organizationId } });
      await prisma.comment.deleteMany({ where: { organizationId } });
      await prisma.watcher.deleteMany({ where: { organizationId } });
      await prisma.ticketEvent.deleteMany({ where: { organizationId } });
      await prisma.ticket.deleteMany({ where: { organizationId } });
      await prisma.refreshToken.deleteMany({ where: { organizationId } });
      await prisma.user.deleteMany({ where: { organizationId } });
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
  });

  it("exposes /health, /ready, OpenAPI JSON, Swagger /docs and X-Request-Id", async () => {
    const health = await request(app).get("/health");
    expect(health.status).toBe(200);
    expect(health.body.success).toBe(true);
    expect(health.headers["x-request-id"]).toBeTruthy();

    const ready = await request(app).get("/ready");
    expect(ready.status).toBe(200);
    expect(ready.body.dependencies.database.status).toBe("up");

    const openApiJson = await request(app).get("/docs/openapi.json");
    expect(openApiJson.status).toBe(200);
    expect(openApiJson.body.openapi).toBe("3.0.3");
    expect(openApiJson.body.paths["/api/v1/tickets"]).toBeTruthy();

    const docsHtml = await request(app).get("/docs/");
    expect(docsHtml.status).toBe(200);
    expect(docsHtml.text).toContain("Swagger UI");
  });

  it("enforces Idempotency-Key deduplication and conflict detection on ticket creation", async () => {
    const key = `idem-${crypto.randomUUID()}`;
    const body = {
      title: "Idempotent plumbing issue",
      description: "Testing duplicate submit protection.",
      priority: "HIGH",
    };

    const first = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${orgAToken}`)
      .set("Idempotency-Key", key)
      .send(body);
    expect(first.status).toBe(201);

    // Give fire-and-forget DB store a tick
    await new Promise((r) => setTimeout(r, 100));

    const replay = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${orgAToken}`)
      .set("Idempotency-Key", key)
      .send(body);
    expect(replay.status).toBe(201);
    expect(replay.headers["idempotency-replayed"]).toBe("true");
    expect(replay.body.data.id).toBe(first.body.data.id);

    // Same key with different payload -> 422 conflict
    const mismatch = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${orgAToken}`)
      .set("Idempotency-Key", key)
      .send({
        title: "Different title",
        description: "Different payload",
      });
    expect(mismatch.status).toBe(422);
  });

  it("supports cursor pagination on GET /api/v1/tickets", async () => {
    for (let i = 1; i <= 3; i++) {
      const res = await request(app)
        .post("/api/v1/tickets")
        .set("Authorization", `Bearer ${orgAToken}`)
        .send({
          title: `Paginated Ticket ${i}`,
          description: `Pagination item ${i}`,
        });
      expect(res.status).toBe(201);
    }

    const page1 = await request(app)
      .get("/api/v1/tickets?limit=2")
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.pagination.hasMore).toBe(true);
    expect(page1.body.pagination.nextCursor).toBeTruthy();

    const page2 = await request(app)
      .get(`/api/v1/tickets?limit=2&cursor=${page1.body.pagination.nextCursor}`)
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(page2.status).toBe(200);
    expect(page2.body.data.length).toBeGreaterThanOrEqual(1);

    const page1Ids = new Set(page1.body.data.map((t: { id: string }) => t.id));
    for (const item of page2.body.data) {
      expect(page1Ids.has(item.id)).toBe(false);
    }
  });

  it("records audit logs and restricts GET /api/v1/audit to Organization Admin within tenant", async () => {
    // Resident denied audit log
    const residentAudit = await request(app)
      .get("/api/v1/audit")
      .set("Authorization", `Bearer ${orgAResidentToken}`);
    expect(residentAudit.status).toBe(403);

    // Org A Admin sees Org A audit logs
    const orgAAudit = await request(app)
      .get("/api/v1/audit")
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(orgAAudit.status).toBe(200);
    expect(orgAAudit.body.data.length).toBeGreaterThan(0);
    expect(
      orgAAudit.body.data.every(
        (entry: { organizationId: string }) => entry.organizationId === orgAId,
      ),
    ).toBe(true);

    // Org B Admin does not see Org A audit logs
    const orgBAudit = await request(app)
      .get("/api/v1/audit")
      .set("Authorization", `Bearer ${orgBToken}`);
    expect(orgBAudit.status).toBe(200);
    expect(
      orgBAudit.body.data.some(
        (entry: { organizationId: string }) => entry.organizationId === orgAId,
      ),
    ).toBe(false);
  });

  it("enforces CR-1 merge guards (self-merge, repeat merge, cross-tenant 404, role denial)", async () => {
    const t1 = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ title: "CR1 Original", description: "Original issue" });
    const t2 = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ title: "CR1 Duplicate", description: "Duplicate issue" });
    const tB = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${orgBToken}`)
      .send({ title: "Org B Ticket", description: "Other tenant" });

    // Self-merge rejected (400)
    const selfMerge = await request(app)
      .patch(`/api/v1/tickets/${t1.body.data.id}/merge`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ originalTicketId: t1.body.data.id });
    expect(selfMerge.status).toBe(400);

    // Resident denied merge (403)
    const residentMerge = await request(app)
      .patch(`/api/v1/tickets/${t2.body.data.id}/merge`)
      .set("Authorization", `Bearer ${orgAResidentToken}`)
      .send({ originalTicketId: t1.body.data.id });
    expect(residentMerge.status).toBe(403);

    // Cross-tenant merge rejected (404)
    const crossMerge = await request(app)
      .patch(`/api/v1/tickets/${t2.body.data.id}/merge`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ originalTicketId: tB.body.data.id });
    expect(crossMerge.status).toBe(404);

    // Valid merge succeeds and writes event on BOTH duplicate and original
    const mergeOk = await request(app)
      .patch(`/api/v1/tickets/${t2.body.data.id}/merge`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ originalTicketId: t1.body.data.id });
    expect(mergeOk.status).toBe(200);

    // Repeat merge rejected (400)
    const repeatMerge = await request(app)
      .patch(`/api/v1/tickets/${t2.body.data.id}/merge`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ originalTicketId: t1.body.data.id });
    expect(repeatMerge.status).toBe(400);

    // Original ticket timeline records MERGED_FROM event
    const originalDetail = await request(app)
      .get(`/api/v1/tickets/${t1.body.data.id}`)
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(
      originalDetail.body.data.events.some(
        (e: { eventType: string; reasonCode: string | null }) =>
          e.eventType === "TICKET_MERGED" &&
          e.reasonCode === `MERGED_FROM:${t2.body.data.id}`,
      ),
    ).toBe(true);
  });
});
