import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../../app";
import prisma from "../../config/database";

describe("Ticket timeline (FR-1.03)", () => {
  const uniqueId = crypto.randomUUID();
  const email = `timeline-${uniqueId}@example.com`;
  const password = "TestPassword123";

  let organizationId: string;
  let adminId: string;
  let technicianId: string;
  let token: string;
  let ticketId: string;

  beforeAll(async () => {
    const register = await request(app).post("/api/v1/auth/register").send({
      organizationName: `Timeline Org ${uniqueId}`,
      name: "Timeline Admin",
      email,
      password,
    });

    organizationId = register.body.data.user.organizationId;
    adminId = register.body.data.user.id;

    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ organizationId, email, password });

    token = login.body.data.accessToken;

    const technician = await prisma.user.create({
      data: {
        organizationId,
        name: "Timeline Technician",
        email: `technician-${uniqueId}@example.com`,
        passwordHash: "test-only-hash",
        role: "TECHNICIAN",
      },
    });

    technicianId = technician.id;

    const created = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${token}`)
      .send({ title: "Leaking tap", description: "Kitchen tap drips." });

    ticketId = created.body.data.id;
  });

  afterAll(async () => {
    if (!organizationId) return;

    await prisma.ticketEvent.deleteMany({ where: { organizationId } });
    await prisma.ticket.deleteMany({ where: { organizationId } });
    await prisma.refreshToken.deleteMany({ where: { organizationId } });
    await prisma.user.deleteMany({ where: { organizationId } });
    await prisma.organization.deleteMany({ where: { id: organizationId } });
  });

  it("starts with a created event that names who raised the ticket", async () => {
    const response = await request(app)
      .get(`/api/v1/tickets/${ticketId}`)
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.createdBy).toEqual({
      id: adminId,
      name: "Timeline Admin",
    });
    expect(response.body.data.events).toHaveLength(1);
    expect(response.body.data.events[0]).toMatchObject({
      eventType: "TICKET_CREATED",
      previousStatus: null,
      newStatus: "NEW",
      actor: {
        id: adminId,
        name: "Timeline Admin",
        role: "ORGANIZATION_ADMIN",
      },
    });
  });

  it("names the assigned technician and lists events oldest first", async () => {
    await request(app)
      .patch(`/api/v1/tickets/${ticketId}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "TRIAGED" });

    await request(app)
      .patch(`/api/v1/tickets/${ticketId}/assign`)
      .set("Authorization", `Bearer ${token}`)
      .send({ technicianId });

    const detail = await request(app)
      .get(`/api/v1/tickets/${ticketId}`)
      .set("Authorization", `Bearer ${token}`);

    expect(
      detail.body.data.events.map(
        (event: { newStatus: string }) => event.newStatus,
      ),
    ).toEqual(["NEW", "TRIAGED", "ASSIGNED"]);

    const list = await request(app)
      .get("/api/v1/tickets")
      .set("Authorization", `Bearer ${token}`);

    expect(list.body.data[0].assignedTo).toEqual({
      id: technicianId,
      name: "Timeline Technician",
    });
  });

  it("never returns password hashes with the names", async () => {
    const detail = await request(app)
      .get(`/api/v1/tickets/${ticketId}`)
      .set("Authorization", `Bearer ${token}`);

    expect(JSON.stringify(detail.body)).not.toContain("passwordHash");
  });
});
