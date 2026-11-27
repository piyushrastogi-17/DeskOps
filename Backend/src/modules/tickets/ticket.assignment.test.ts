
import request from "supertest";
import { describe, it, expect } from "vitest";
import app from "../../app";
import prisma from "../../config/database";

describe("Ticket assignment concurrency", () => {
  it("should allow exactly one successful assignment from 20 parallel requests", async () => {
    const uniqueId = crypto.randomUUID();

    // Register an organization and its admin
    const registerResponse = await request(app)
      .post("/api/v1/auth/register")
      .send({
        organizationName: `Concurrency Org ${uniqueId}`,
        name: "Concurrency Admin",
        email: `admin-${uniqueId}@example.com`,
        password: "TestPassword123",
      });

    expect(registerResponse.status).toBe(201);

    const organizationId =
      registerResponse.body.data.user.organizationId;

    // Log in as the admin
    const loginResponse = await request(app)
      .post("/api/v1/auth/login")
      .send({
        organizationId,
        email: `admin-${uniqueId}@example.com`,
        password: "TestPassword123",
      });

    expect(loginResponse.status).toBe(200);

    const token = loginResponse.body.data.accessToken;
    const adminId = loginResponse.body.data.user.id;

    // Create a technician directly in the database
    const technician = await prisma.user.create({
      data: {
        organizationId,
        name: "Test Technician",
        email: `technician-${uniqueId}@example.com`,
        passwordHash: "test-only-hash",
        role: "TECHNICIAN",
      },
    });

    // Create a ticket
    const ticketResponse = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title: "Concurrency test ticket",
        description: "Testing simultaneous assignment requests.",
      });

    expect(ticketResponse.status).toBe(201);

    const ticketId = ticketResponse.body.data.id;

    // Move the ticket from NEW to TRIAGED
    const triageResponse = await request(app)
      .patch(`/api/v1/tickets/${ticketId}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "TRIAGED" });

    expect(triageResponse.status).toBe(200);

    // Fire 20 assignment requests simultaneously
    const requests = Array.from({ length: 20 }, () =>
      request(app)
        .patch(`/api/v1/tickets/${ticketId}/assign`)
        .set("Authorization", `Bearer ${token}`)
        .send({ technicianId: technician.id }),
    );

    const responses = await Promise.all(requests);

    // Exactly one request must succeed
    const successfulRequests = responses.filter(
      (response) => response.status === 200,
    );

    expect(successfulRequests).toHaveLength(1);

    // The remaining requests should be rejected
    const rejectedRequests = responses.filter(
      (response) => response.status === 409,
    );

    expect(rejectedRequests).toHaveLength(19);

    // Verify the ticket was assigned only once
    const assignedTicket = await prisma.ticket.findFirst({
      where: {
        id: ticketId,
        organizationId,
      },
    });

    expect(assignedTicket?.assignedToId).toBe(technician.id);
    expect(assignedTicket?.status).toBe("ASSIGNED");

    // Verify only one assignment event was recorded
    const assignmentEvents = await prisma.ticketEvent.findMany({
      where: {
        organizationId,
        ticketId,
        reasonCode: "TICKET_ASSIGNED",
      },
    });

    expect(assignmentEvents).toHaveLength(1);
  });
});
