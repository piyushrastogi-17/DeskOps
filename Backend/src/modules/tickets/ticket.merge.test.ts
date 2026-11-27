import request from "supertest";
import { describe, it, expect } from "vitest";
import app from "../../app";
import prisma from "../../config/database";

describe("CR-1: Ticket merge", () => {
  it("should merge a duplicate ticket, transfer comments and watchers, and close the duplicate", async () => {
    const uniqueId = crypto.randomUUID();

    // Register an organization
    const register = await request(app)
      .post("/api/v1/auth/register")
      .send({
        organizationName: `Merge Org ${uniqueId}`,
        name: "Merge Admin",
        email: `merge-${uniqueId}@example.com`,
        password: "TestPassword123",
      });

    expect(register.status).toBe(201);

    const organizationId = register.body.data.user.organizationId;
    const userId = register.body.data.user.id;

    // Login
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({
        organizationId,
        email: `merge-${uniqueId}@example.com`,
        password: "TestPassword123",
      });

    expect(login.status).toBe(200);

    const token = login.body.data.accessToken;

    // Create the original ticket
    const originalResponse = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title: "Original maintenance ticket",
        description: "Original issue description",
      });

    expect(originalResponse.status).toBe(201);

    const originalTicketId = originalResponse.body.data.id;

    // Create the duplicate ticket
    const duplicateResponse = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title: "Duplicate maintenance ticket",
        description: "Duplicate issue description",
      });

    expect(duplicateResponse.status).toBe(201);

    const duplicateTicketId = duplicateResponse.body.data.id;

    // Create a comment on the duplicate ticket
    const comment = await prisma.comment.create({
      data: {
        organizationId,
        ticketId: duplicateTicketId,
        authorId: userId,
        content: "Comment from the duplicate ticket",
        isInternal: false,
      },
    });

    // Add a watcher to the duplicate ticket
    await prisma.watcher.create({
      data: {
        organizationId,
        ticketId: duplicateTicketId,
        userId,
      },
    });

    // Merge duplicate into original
    const mergeResponse = await request(app)
      .patch(`/api/v1/tickets/${duplicateTicketId}/merge`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        originalTicketId,
      });

    expect(mergeResponse.status).toBe(200);

    // Verify duplicate ticket is closed and linked
    const duplicateTicket = await prisma.ticket.findFirst({
      where: {
        id: duplicateTicketId,
        organizationId,
      },
    });

    expect(duplicateTicket?.status).toBe("CLOSED");
    expect(duplicateTicket?.mergedIntoId).toBe(originalTicketId);

    // Verify comment was transferred
    const transferredComment = await prisma.comment.findUnique({
      where: {
        id: comment.id,
      },
    });

    expect(transferredComment?.ticketId).toBe(originalTicketId);

    // Verify watcher was transferred
    const originalWatcher = await prisma.watcher.findFirst({
      where: {
        organizationId,
        ticketId: originalTicketId,
        userId,
      },
    });

    expect(originalWatcher).not.toBeNull();

    // Verify watcher was removed from duplicate
    const duplicateWatcher = await prisma.watcher.findFirst({
      where: {
        organizationId,
        ticketId: duplicateTicketId,
        userId,
      },
    });

    expect(duplicateWatcher).toBeNull();

    // Verify merge event exists
    const mergeEvent = await prisma.ticketEvent.findFirst({
      where: {
        organizationId,
        ticketId: duplicateTicketId,
        eventType: "TICKET_MERGED",
      },
    });

    expect(mergeEvent).not.toBeNull();
    expect(mergeEvent?.actorId).toBe(userId);
  });
});