
import request from "supertest";
import bcrypt from "bcryptjs";
import { UserRole, TicketStatus, TicketEventType } from "@prisma/client";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import app from "../../app";
import prisma from "../../config/database";

describe("Ticket role-based permissions (NFR-02)", () => {
  let organizationId: string;

  const password = "TestPassword123";
  const uniqueId = crypto.randomUUID();

  const users = {
    admin: {
      name: "Permission Admin",
      email: `admin-${uniqueId}@test.com`,
      role: UserRole.ORGANIZATION_ADMIN,
      id: "",
      token: "",
    },
    serviceDesk: {
      name: "Permission Service Desk",
      email: `service-${uniqueId}@test.com`,
      role: UserRole.SERVICE_DESK,
      id: "",
      token: "",
    },
    technician: {
      name: "Permission Technician",
      email: `technician-${uniqueId}@test.com`,
      role: UserRole.TECHNICIAN,
      id: "",
      token: "",
    },
    resident: {
      name: "Permission Resident",
      email: `resident-${uniqueId}@test.com`,
      role: UserRole.RESIDENT,
      id: "",
      token: "",
    },
  };

  let residentTicketId: string;
  let technicianTicketId: string;
  let assignmentTicketId: string;

  let adminStatusTicketId: string;
  let technicianStatusTicketId: string;
  let residentStatusTicketId: string;

  let outsiderTicketId: string;

  let duplicateTicketId: string;
  let originalTicketId: string;

  let deniedDuplicateTicketId: string;
  let deniedOriginalTicketId: string;

  beforeAll(async () => {
    const registration = await request(app)
      .post("/api/v1/auth/register")
      .send({
        organizationName: `Permission Test Org ${uniqueId}`,
        name: "Permission Test Admin",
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
      status: TicketStatus = TicketStatus.NEW,
    ) => {
      return prisma.ticket.create({
        data: {
          organizationId,
          createdById,
          assignedToId,
          title,
          description: "Ticket created for permission testing",
          status,
        },
      });
    };

    const residentTicket = await createTestTicket(
      "Resident-owned permission ticket",
      users.resident.id,
    );
    residentTicketId = residentTicket.id;

    const technicianTicket = await createTestTicket(
      "Technician-assigned permission ticket",
      users.resident.id,
      users.technician.id,
    );
    technicianTicketId = technicianTicket.id;

    const outsiderTicket = await createTestTicket(
      "Another user's permission ticket",
      users.admin.id,
    );
    outsiderTicketId = outsiderTicket.id;

    const assignmentTicket = await createTestTicket(
      "Ticket available for assignment",
      users.resident.id,
      undefined,
      TicketStatus.TRIAGED,
    );
    assignmentTicketId = assignmentTicket.id;

    const adminStatusTicket = await createTestTicket(
      "Admin status permission ticket",
      users.resident.id,
    );
    adminStatusTicketId = adminStatusTicket.id;

    const technicianStatusTicket = await createTestTicket(
      "Technician status permission ticket",
      users.resident.id,
      users.technician.id,
    );
    technicianStatusTicketId = technicianStatusTicket.id;

    const residentStatusTicket = await createTestTicket(
      "Resident status permission ticket",
      users.resident.id,
    );
    residentStatusTicketId = residentStatusTicket.id;

    const originalTicket = await createTestTicket(
      "Original merge permission ticket",
      users.resident.id,
    );
    originalTicketId = originalTicket.id;

    const duplicateTicket = await createTestTicket(
      "Duplicate merge permission ticket",
      users.resident.id,
    );
    duplicateTicketId = duplicateTicket.id;

    const deniedOriginalTicket = await createTestTicket(
      "Denied merge original ticket",
      users.resident.id,
    );
    deniedOriginalTicketId = deniedOriginalTicket.id;

    const deniedDuplicateTicket = await createTestTicket(
      "Denied merge duplicate ticket",
      users.resident.id,
    );
    deniedDuplicateTicketId = deniedDuplicateTicket.id;
  });

  afterAll(async () => {
    if (!organizationId) return;

    await prisma.auditLog.deleteMany({ where: { organizationId } });
    await prisma.comment.deleteMany({
      where: { organizationId },
    });

    await prisma.watcher.deleteMany({
      where: { organizationId },
    });

    await prisma.ticketEvent.deleteMany({
      where: { organizationId },
    });

    await prisma.ticket.deleteMany({
      where: { organizationId },
    });

    await prisma.refreshToken.deleteMany({
      where: { organizationId },
    });

    await prisma.user.deleteMany({
      where: { organizationId },
    });

    await prisma.organization.deleteMany({
      where: { id: organizationId },
    });
  });

  // CREATE TICKET

  it("allows residents to create tickets", async () => {
    const response = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${users.resident.token}`)
      .send({
        title: "Resident-created ticket",
        description: "Created for permission testing",
      });

    expect(response.status).toBe(201);
    expect(response.body.data.createdById).toBe(users.resident.id);
  });

  it("allows service desk users to create tickets", async () => {
    const response = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${users.serviceDesk.token}`)
      .send({
        title: "Service desk-created ticket",
        description: "Created for permission testing",
      });

    expect(response.status).toBe(201);
  });

  it("denies technicians from creating tickets", async () => {
    const response = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${users.technician.token}`)
      .send({
        title: "Unauthorized ticket",
        description: "Should not be created",
      });

    expect(response.status).toBe(403);
  });

  // LIST TICKETS

  it("allows admins to list tickets", async () => {
    const response = await request(app)
      .get("/api/v1/tickets")
      .set("Authorization", `Bearer ${users.admin.token}`);

    expect(response.status).toBe(200);
    expect(
      response.body.data.some(
        (ticket: { id: string }) => ticket.id === outsiderTicketId,
      ),
    ).toBe(true);
  });

  it("allows residents to list only their own tickets", async () => {
    const response = await request(app)
      .get("/api/v1/tickets")
      .set("Authorization", `Bearer ${users.resident.token}`);

    expect(response.status).toBe(200);

    expect(
      response.body.data.some(
        (ticket: { id: string }) => ticket.id === residentTicketId,
      ),
    ).toBe(true);

    expect(
      response.body.data.some(
        (ticket: { id: string }) => ticket.id === outsiderTicketId,
      ),
    ).toBe(false);
  });

  it("allows technicians to list only their assigned tickets", async () => {
    const response = await request(app)
      .get("/api/v1/tickets")
      .set("Authorization", `Bearer ${users.technician.token}`);

    expect(response.status).toBe(200);

    expect(
      response.body.data.some(
        (ticket: { id: string }) => ticket.id === technicianTicketId,
      ),
    ).toBe(true);

    expect(
      response.body.data.some(
        (ticket: { id: string }) => ticket.id === residentTicketId,
      ),
    ).toBe(false);
  });

  // VIEW TICKET

  it("allows admins to view tickets", async () => {
    const response = await request(app)
      .get(`/api/v1/tickets/${outsiderTicketId}`)
      .set("Authorization", `Bearer ${users.admin.token}`);

    expect(response.status).toBe(200);
  });

  it("allows residents to view their own tickets", async () => {
    const response = await request(app)
      .get(`/api/v1/tickets/${residentTicketId}`)
      .set("Authorization", `Bearer ${users.resident.token}`);

    expect(response.status).toBe(200);
  });

  it("returns ticket events in chronological order to authorized users", async () => {
    const olderDate = new Date("2026-01-01T10:00:00.000Z");
    const newerDate = new Date("2026-01-01T11:00:00.000Z");

    await prisma.ticketEvent.createMany({
      data: [
        {
          organizationId,
          ticketId: residentTicketId,
          actorId: users.resident.id,
          eventType: TicketEventType.STATUS_CHANGED,
          previousStatus: TicketStatus.NEW,
          newStatus: TicketStatus.TRIAGED,
          createdAt: newerDate,
        },
        {
          organizationId,
          ticketId: residentTicketId,
          actorId: users.resident.id,
          eventType: TicketEventType.STATUS_CHANGED,
          previousStatus: TicketStatus.NEW,
          newStatus: TicketStatus.NEW,
          createdAt: olderDate,
        },
      ],
    });

    const response = await request(app)
      .get(`/api/v1/tickets/${residentTicketId}`)
      .set("Authorization", `Bearer ${users.resident.token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.events).toHaveLength(2);

    expect(
      new Date(response.body.data.events[0].createdAt).getTime(),
    ).toBe(olderDate.getTime());

    expect(
      new Date(response.body.data.events[1].createdAt).getTime(),
    ).toBe(newerDate.getTime());
  });

  it("denies residents access to another user's ticket", async () => {
    const response = await request(app)
      .get(`/api/v1/tickets/${outsiderTicketId}`)
      .set("Authorization", `Bearer ${users.resident.token}`);

    expect(response.status).toBe(404);
  });

  it("allows technicians to view assigned tickets", async () => {
    const response = await request(app)
      .get(`/api/v1/tickets/${technicianTicketId}`)
      .set("Authorization", `Bearer ${users.technician.token}`);

    expect(response.status).toBe(200);
  });

  it("denies technicians access to unassigned tickets", async () => {
    const response = await request(app)
      .get(`/api/v1/tickets/${residentTicketId}`)
      .set("Authorization", `Bearer ${users.technician.token}`);

    expect(response.status).toBe(404);
  });

  // UPDATE TICKET STATUS

  it("allows admins to update ticket status", async () => {
    const response = await request(app)
      .patch(`/api/v1/tickets/${adminStatusTicketId}/status`)
      .set("Authorization", `Bearer ${users.admin.token}`)
      .send({
        status: TicketStatus.TRIAGED,
      });

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe(TicketStatus.TRIAGED);
  });

  it("allows assigned technicians to update ticket status", async () => {
    const response = await request(app)
      .patch(`/api/v1/tickets/${technicianStatusTicketId}/status`)
      .set("Authorization", `Bearer ${users.technician.token}`)
      .send({
        status: TicketStatus.TRIAGED,
      });

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe(TicketStatus.TRIAGED);
  });

  it("denies residents from updating ticket status", async () => {
    const response = await request(app)
      .patch(`/api/v1/tickets/${residentStatusTicketId}/status`)
      .set("Authorization", `Bearer ${users.resident.token}`)
      .send({
        status: TicketStatus.TRIAGED,
      });

    expect(response.status).toBe(403);
  });

  it("denies technicians from updating unassigned tickets", async () => {
    const response = await request(app)
      .patch(`/api/v1/tickets/${residentTicketId}/status`)
      .set("Authorization", `Bearer ${users.technician.token}`)
      .send({
        status: TicketStatus.TRIAGED,
      });

    expect(response.status).toBe(404);
  });

  // ASSIGN TECHNICIAN

  it("allows service desk users to assign technicians", async () => {
    const response = await request(app)
      .patch(`/api/v1/tickets/${assignmentTicketId}/assign`)
      .set("Authorization", `Bearer ${users.serviceDesk.token}`)
      .send({
        technicianId: users.technician.id,
      });

    expect(response.status).toBe(200);
    expect(response.body.data.assignedToId).toBe(users.technician.id);
  });

  it("denies technicians from assigning tickets", async () => {
    const response = await request(app)
      .patch(`/api/v1/tickets/${residentTicketId}/assign`)
      .set("Authorization", `Bearer ${users.technician.token}`)
      .send({
        technicianId: users.technician.id,
      });

    expect(response.status).toBe(403);
  });

  it("denies residents from assigning tickets", async () => {
    const response = await request(app)
      .patch(`/api/v1/tickets/${residentTicketId}/assign`)
      .set("Authorization", `Bearer ${users.resident.token}`)
      .send({
        technicianId: users.technician.id,
      });

    expect(response.status).toBe(403);
  });

  // MERGE TICKETS

  it("allows service desk users to merge duplicate tickets", async () => {
    const response = await request(app)
      .patch(`/api/v1/tickets/${duplicateTicketId}/merge`)
      .set("Authorization", `Bearer ${users.serviceDesk.token}`)
      .send({
        originalTicketId,
      });

    expect(response.status).toBe(200);
  });

  it("denies technicians from merging tickets", async () => {
    const response = await request(app)
      .patch(`/api/v1/tickets/${deniedDuplicateTicketId}/merge`)
      .set("Authorization", `Bearer ${users.technician.token}`)
      .send({
        originalTicketId: deniedOriginalTicketId,
      });

    expect(response.status).toBe(403);
  });

  it("denies residents from merging tickets", async () => {
    const response = await request(app)
      .patch(`/api/v1/tickets/${deniedDuplicateTicketId}/merge`)
      .set("Authorization", `Bearer ${users.resident.token}`)
      .send({
        originalTicketId: deniedOriginalTicketId,
      });

    expect(response.status).toBe(403);
  });
});
