
import request from "supertest";
import bcrypt from "bcryptjs";
import { UserRole, TicketStatus, TicketPriority } from "@prisma/client";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import app from "../../app";
import prisma from "../../config/database";

describe("Comments role-based permissions (NFR-02)", () => {
  let organizationId: string;

  const uniqueId = crypto.randomUUID();
  const password = "TestPassword123";

  const users = {
    admin: {
      name: "Comments Admin",
      email: `admin-${uniqueId}@test.com`,
      role: UserRole.ORGANIZATION_ADMIN,
      id: "",
      token: "",
    },
    serviceDesk: {
      name: "Comments Service Desk",
      email: `service-${uniqueId}@test.com`,
      role: UserRole.SERVICE_DESK,
      id: "",
      token: "",
    },
    technician: {
      name: "Comments Technician",
      email: `technician-${uniqueId}@test.com`,
      role: UserRole.TECHNICIAN,
      id: "",
      token: "",
    },
    resident: {
      name: "Comments Resident",
      email: `resident-${uniqueId}@test.com`,
      role: UserRole.RESIDENT,
      id: "",
      token: "",
    },
  };

  let residentTicketId: string;
  let outsiderTicketId: string;
  let technicianTicketId: string;

  beforeAll(async () => {
    const registration = await request(app)
      .post("/api/v1/auth/register")
      .send({
        organizationName: `Comments Test Org ${uniqueId}`,
        name: "Comments Test Admin",
        email: `org-admin-${uniqueId}@test.com`,
        password,
      });

    expect(registration.status).toBe(201);
    organizationId = registration.body.data.user.organizationId;

    const passwordHash = await bcrypt.hash(password, 12);

    for (const user of Object.values(users)) {
      const created = await prisma.user.create({
        data: {
          organizationId,
          name: user.name,
          email: user.email,
          passwordHash,
          role: user.role,
        },
      });

      user.id = created.id;

      const login = await request(app)
        .post("/api/v1/auth/login")
        .send({
          organizationId,
          email: user.email,
          password,
        });

      expect(login.status).toBe(200);
      user.token = login.body.data.accessToken;
    }

    const createTestTicket = async (
      title: string,
      createdById: string,
      assignedToId?: string,
    ) => {
      return prisma.ticket.create({
        data: {
          organizationId,
          createdById,
          assignedToId,
          title,
          description: "Ticket for comment permission testing",
          status: TicketStatus.NEW,
          priority: TicketPriority.MEDIUM,
        },
      });
    };

    const residentTicket = await createTestTicket(
      "Resident-owned comments ticket",
      users.resident.id,
    );
    residentTicketId = residentTicket.id;

    const outsiderTicket = await createTestTicket(
      "Another user's comments ticket",
      users.admin.id,
    );
    outsiderTicketId = outsiderTicket.id;

    const technicianTicket = await createTestTicket(
      "Technician-assigned comments ticket",
      users.resident.id,
      users.technician.id,
    );
    technicianTicketId = technicianTicket.id;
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

  // CREATE COMMENTS

  it("allows admins to create public comments", async () => {
    const response = await request(app)
      .post(`/api/v1/comments/${residentTicketId}`)
      .set("Authorization", `Bearer ${users.admin.token}`)
      .send({
        content: "Public comment from admin",
        isInternal: false,
      });

    expect(response.status).toBe(201);
    expect(response.body.data.isInternal).toBe(false);
  });

  it("allows admins to create internal comments", async () => {
    const response = await request(app)
      .post(`/api/v1/comments/${residentTicketId}`)
      .set("Authorization", `Bearer ${users.admin.token}`)
      .send({
        content: "Internal note from admin",
        isInternal: true,
      });

    expect(response.status).toBe(201);
    expect(response.body.data.isInternal).toBe(true);
  });

  it("allows service desk users to create internal comments", async () => {
    const response = await request(app)
      .post(`/api/v1/comments/${residentTicketId}`)
      .set("Authorization", `Bearer ${users.serviceDesk.token}`)
      .send({
        content: "Internal note from service desk",
        isInternal: true,
      });

    expect(response.status).toBe(201);
    expect(response.body.data.isInternal).toBe(true);
  });

  it("allows residents to create public comments on their own tickets", async () => {
    const response = await request(app)
      .post(`/api/v1/comments/${residentTicketId}`)
      .set("Authorization", `Bearer ${users.resident.token}`)
      .send({
        content: "Public comment from resident",
        isInternal: false,
      });

    expect(response.status).toBe(201);
    expect(response.body.data.isInternal).toBe(false);
  });

  it("denies residents from creating internal comments", async () => {
    const response = await request(app)
      .post(`/api/v1/comments/${residentTicketId}`)
      .set("Authorization", `Bearer ${users.resident.token}`)
      .send({
        content: "Unauthorized internal note",
        isInternal: true,
      });

    expect(response.status).toBe(403);
  });

  it("allows assigned technicians to create internal comments", async () => {
    const response = await request(app)
      .post(`/api/v1/comments/${technicianTicketId}`)
      .set("Authorization", `Bearer ${users.technician.token}`)
      .send({
        content: "Technician internal note",
        isInternal: true,
      });

    expect(response.status).toBe(201);
    expect(response.body.data.isInternal).toBe(true);
  });

  it("denies technicians from commenting on unassigned tickets", async () => {
    const response = await request(app)
      .post(`/api/v1/comments/${residentTicketId}`)
      .set("Authorization", `Bearer ${users.technician.token}`)
      .send({
        content: "Unauthorized technician comment",
        isInternal: false,
      });

    expect(response.status).toBe(404);
  });

  it("denies residents from commenting on another user's ticket", async () => {
    const response = await request(app)
      .post(`/api/v1/comments/${outsiderTicketId}`)
      .set("Authorization", `Bearer ${users.resident.token}`)
      .send({
        content: "Unauthorized resident comment",
        isInternal: false,
      });

    expect(response.status).toBe(404);
  });

  it("rejects empty comments", async () => {
    const response = await request(app)
      .post(`/api/v1/comments/${residentTicketId}`)
      .set("Authorization", `Bearer ${users.admin.token}`)
      .send({
        content: "   ",
        isInternal: false,
      });

    expect(response.status).toBe(400);
  });

  // READ COMMENTS

  it("allows admins to retrieve all comments", async () => {
    const response = await request(app)
      .get(`/api/v1/comments/${residentTicketId}`)
      .set("Authorization", `Bearer ${users.admin.token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.length).toBeGreaterThanOrEqual(3);
    expect(
      response.body.data.some(
        (comment: { isInternal: boolean }) => comment.isInternal,
      ),
    ).toBe(true);
  });

  it("allows residents to retrieve public comments on their own tickets only", async () => {
    const response = await request(app)
      .get(`/api/v1/comments/${residentTicketId}`)
      .set("Authorization", `Bearer ${users.resident.token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.length).toBeGreaterThan(0);

    expect(
      response.body.data.every(
        (comment: { isInternal: boolean }) => !comment.isInternal,
      ),
    ).toBe(true);
  });

  it("denies residents access to comments on another user's ticket", async () => {
    const response = await request(app)
      .get(`/api/v1/comments/${outsiderTicketId}`)
      .set("Authorization", `Bearer ${users.resident.token}`);

    expect(response.status).toBe(404);
  });

  it("allows assigned technicians to retrieve ticket comments", async () => {
    const response = await request(app)
      .get(`/api/v1/comments/${technicianTicketId}`)
      .set("Authorization", `Bearer ${users.technician.token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.length).toBeGreaterThan(0);
  });

  it("denies technicians access to comments on unassigned tickets", async () => {
    const response = await request(app)
      .get(`/api/v1/comments/${residentTicketId}`)
      .set("Authorization", `Bearer ${users.technician.token}`);

    expect(response.status).toBe(404);
  });

  // AUTHENTICATION

  it("rejects unauthenticated requests to retrieve comments", async () => {
    const response = await request(app)
      .get(`/api/v1/comments/${residentTicketId}`);

    expect(response.status).toBe(401);
  });

  it("rejects unauthenticated requests to create comments", async () => {
    const response = await request(app)
      .post(`/api/v1/comments/${residentTicketId}`)
      .send({
        content: "Unauthenticated comment",
        isInternal: false,
      });

    expect(response.status).toBe(401);
  });
});
