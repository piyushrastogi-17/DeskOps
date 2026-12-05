import request from "supertest";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import app from "../../app";
import prisma from "../../config/database";

describe("Comments Feature", () => {
  let organizationId: string;
  let token: string;
  let adminId: string;
  let ticketId: string;

  beforeAll(async () => {
    const uniqueId = crypto.randomUUID();

    // Register organization
    const organization = await request(app)
      .post("/api/v1/auth/register")
      .send({
        organizationName: `Comments Test Org ${uniqueId}`,
        name: "Comments Admin",
        email: `comments-${uniqueId}@test.com`,
        password: "TestPassword123",
      });

    expect(organization.status).toBe(201);

    organizationId = organization.body.data.user.organizationId;
    adminId = organization.body.data.user.id;

    // Login
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({
        organizationId,
        email: `comments-${uniqueId}@test.com`,
        password: "TestPassword123",
      });

    expect(login.status).toBe(200);

    token = login.body.data.accessToken;

    // Create ticket directly through Prisma
    const ticket = await prisma.ticket.create({
      data: {
        organizationId,
        // createdById: adminId,
        title: "Comments Test Ticket",
        description: "Ticket for testing comments",
        status: "NEW",
        priority: "MEDIUM",
      },
    });

    ticketId = ticket.id;
  });

  afterAll(async () => {
    if (!organizationId) return;

    await prisma.auditLog.deleteMany({ where: { organizationId } });
    await prisma.comment.deleteMany({ where: { organizationId } });
    await prisma.watcher.deleteMany({ where: { organizationId } });
    await prisma.ticketEvent.deleteMany({ where: { organizationId } });
    await prisma.ticket.deleteMany({ where: { organizationId } });
    await prisma.refreshToken.deleteMany({ where: { organizationId } });
    await prisma.user.deleteMany({ where: { organizationId } });
    await prisma.organization.deleteMany({ where: { id: organizationId } });
  });

  it("should create a public comment", async () => {
    const response = await request(app)
      .post(`/api/v1/comments/${ticketId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        content: "This is a public comment",
        isInternal: false,
      });

    expect(response.status).toBe(201);
    expect(response.body.data.content).toBe("This is a public comment");
    expect(response.body.data.isInternal).toBe(false);
  });

  it("should create an internal comment as an admin", async () => {
    const response = await request(app)
      .post(`/api/v1/comments/${ticketId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        content: "This is an internal note",
        isInternal: true,
      });

    expect(response.status).toBe(201);
    expect(response.body.data.isInternal).toBe(true);
  });

  it("should reject an empty comment", async () => {
    const response = await request(app)
      .post(`/api/v1/comments/${ticketId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        content: "   ",
        isInternal: false,
      });

    expect(response.status).toBe(400);
  });

  it("should retrieve comments for the ticket", async () => {
    const response = await request(app)
      .get(`/api/v1/comments/${ticketId}`)
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.length).toBeGreaterThanOrEqual(2);
  });
});