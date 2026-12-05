import request from "supertest";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";
import app from "../../app";
import prisma from "../../config/database";
describe("Ticket tenant isolation", () => {
  const organizationIds: string[] = [];
  let organizationAToken: string;
  let organizationBToken: string;
  let organizationBTicketId: string;
  async function registerOrganization(label: string) {
    const uniqueId = crypto.randomUUID();
    const email = `${label.toLowerCase().replace(/\s+/g, "-")}-${uniqueId}@test.com`;
    const registration = await request(app)
      .post("/api/v1/auth/register")
      .send({
        organizationName: `${label} ${uniqueId}`,
        name: `${label} Admin`,
        email,
        password: "TestPassword123",
      });
    expect(registration.status, JSON.stringify(registration.body)).toBe(201);
    const organizationId =
      registration.body.data.user.organizationId;
    organizationIds.push(organizationId);
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({
        organizationId,
        email,
        password: "TestPassword123",
      });
    expect(login.status).toBe(200);
    return {
      organizationId,
      token: login.body.data.accessToken,
    };
  }
  beforeAll(async () => {
    const organizationA = await registerOrganization("Tenant A");
    const organizationB = await registerOrganization("Tenant B");
    organizationAToken = organizationA.token;
    organizationBToken = organizationB.token;
    const ticket = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${organizationBToken}`)
      .send({
        title: "Tenant B private ticket",
        description: "This ticket must not be visible to Tenant A.",
      });
    expect(ticket.status).toBe(201);
    organizationBTicketId = ticket.body.data.id;
  });
  afterAll(async () => {
    for (const organizationId of organizationIds) {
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
  it("should prevent Organization A from reading Organization B's ticket", async () => {
    const response = await request(app)
      .get(`/api/v1/tickets/${organizationBTicketId}`)
      .set("Authorization", `Bearer ${organizationAToken}`);
    expect(response.status).toBe(404);
  });
  it("should allow Organization B to read its own ticket", async () => {
    const response = await request(app)
      .get(`/api/v1/tickets/${organizationBTicketId}`)
      .set("Authorization", `Bearer ${organizationBToken}`);
    expect(response.status).toBe(200);
    expect(response.body.data.id).toBe(organizationBTicketId);
  });
});

