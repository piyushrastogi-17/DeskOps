import request from "supertest";
import { TicketStatus } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../../app";
import prisma from "../../config/database";
import {
  createTestOrganization,
  deleteTestOrganization,
  type TestOrganization,
  type TestUser,
} from "./ticket.test-helpers";

type Person = Exclude<keyof TestOrganization, "id">;

describe("Ticket permissions (NFR-02, design doc section 4)", () => {
  let org: TestOrganization;

  beforeAll(async () => {
    org = await createTestOrganization();
  });

  afterAll(async () => {
    if (org) await deleteTestOrganization(org.id);
  });

  function createTicket(status: TicketStatus, assigned = true) {
    return prisma.ticket.create({
      data: {
        organizationId: org.id,
        createdById: org.resident.id,
        assignedToId: assigned ? org.technician.id : null,
        title: "Permission test ticket",
        description: "Ticket for testing permissions",
        status,
        resolvedAt: status === TicketStatus.RESOLVED ? new Date() : null,
      },
    });
  }

  const as = (user: TestUser) => ({ Authorization: `Bearer ${user.token}` });

  function setStatus(ticketId: string, user: TestUser, status: TicketStatus) {
    return request(app)
      .patch(`/api/v1/tickets/${ticketId}/status`)
      .set(as(user))
      .send({ status });
  }

  it.each<[Person, number]>([
    ["resident", 201],
    ["staff", 201],
    ["admin", 201],
    ["technician", 403],
  ])("creating a ticket as %s gives %i", async (person, expected) => {
    const response = await request(app)
      .post("/api/v1/tickets")
      .set(as(org[person]))
      .send({ title: "New ticket", description: "Something broke." });

    expect(response.status).toBe(expected);
  });

  const transitions: [TicketStatus, TicketStatus, Person, number][] = [
    ["NEW", "TRIAGED", "staff", 200],
    ["NEW", "TRIAGED", "admin", 200],
    ["NEW", "TRIAGED", "technician", 403],
    ["NEW", "TRIAGED", "resident", 403],
    ["ASSIGNED", "IN_PROGRESS", "technician", 200],
    ["ASSIGNED", "IN_PROGRESS", "admin", 200],
    ["ASSIGNED", "IN_PROGRESS", "staff", 403],
    ["ASSIGNED", "IN_PROGRESS", "otherTechnician", 404],
    ["IN_PROGRESS", "ON_HOLD", "technician", 200],
    ["IN_PROGRESS", "ON_HOLD", "staff", 200],
    ["IN_PROGRESS", "ON_HOLD", "resident", 403],
    ["ON_HOLD", "IN_PROGRESS", "staff", 200],
    ["ON_HOLD", "IN_PROGRESS", "resident", 403],
    ["IN_PROGRESS", "RESOLVED", "technician", 200],
    ["IN_PROGRESS", "RESOLVED", "resident", 403],
    ["RESOLVED", "CLOSED", "technician", 200],
    ["RESOLVED", "CLOSED", "staff", 200],
    ["RESOLVED", "CLOSED", "resident", 403],
  ];

  it.each(transitions)("%s to %s as %s gives %i", async (from, to, person, expected) => {
    const ticket = await createTicket(from);

    expect((await setStatus(ticket.id, org[person], to)).status).toBe(expected);
  });

  it.each<[Person, number]>([
    ["staff", 200],
    ["admin", 200],
    ["technician", 403],
    ["resident", 403],
  ])("assigning as %s gives %i", async (person, expected) => {
    const ticket = await createTicket(TicketStatus.TRIAGED, false);
    const response = await request(app)
      .patch(`/api/v1/tickets/${ticket.id}/assign`)
      .set(as(org[person]))
      .send({ technicianId: org.technician.id });

    expect(response.status).toBe(expected);
  });

  it.each<[Person, number]>([
    ["staff", 200],
    ["technician", 403],
    ["resident", 403],
  ])("merging as %s gives %i", async (person, expected) => {
    const original = await createTicket(TicketStatus.NEW);
    const duplicate = await createTicket(TicketStatus.NEW);
    const response = await request(app)
      .patch(`/api/v1/tickets/${duplicate.id}/merge`)
      .set(as(org[person]))
      .send({ originalTicketId: original.id });

    expect(response.status).toBe(expected);
  });

  it("cannot reach ASSIGNED through the status endpoint", async () => {
    const triaged = await createTicket(TicketStatus.TRIAGED, false);
    const resolved = await createTicket(TicketStatus.RESOLVED);

    expect((await setStatus(triaged.id, org.admin, "ASSIGNED")).status).toBe(400);
    expect((await setStatus(resolved.id, org.admin, "ASSIGNED")).status).toBe(400);
  });

  it("shows residents and technicians only their own tickets", async () => {
    const ticket = await createTicket(TicketStatus.ASSIGNED);
    const listIds = async (user: TestUser) => {
      const response = await request(app).get("/api/v1/tickets").set(as(user));

      return response.body.data.map((item: { id: string }) => item.id);
    };
    const detail = async (user: TestUser) =>
      (await request(app).get(`/api/v1/tickets/${ticket.id}`).set(as(user))).status;

    for (const user of [org.admin, org.staff, org.technician, org.resident]) {
      expect(await listIds(user)).toContain(ticket.id);
      expect(await detail(user)).toBe(200);
    }

    for (const user of [org.otherTechnician, org.otherResident]) {
      expect(await listIds(user)).not.toContain(ticket.id);
      expect(await detail(user)).toBe(404);
    }
  });

  it("returns the actions each role can take", async () => {
    const ticket = await createTicket(TicketStatus.RESOLVED);
    const actions = async (user: TestUser) =>
      (await request(app).get(`/api/v1/tickets/${ticket.id}`).set(as(user))).body
        .data.allowedActions;

    expect(await actions(org.staff)).toEqual(["close", "reopen"]);
    expect(await actions(org.technician)).toEqual(["close"]);
    expect(await actions(org.resident)).toEqual(["reopen"]);
  });

  it("hides merge events from residents", async () => {
    const original = await createTicket(TicketStatus.NEW);
    const duplicate = await createTicket(TicketStatus.NEW);

    await request(app)
      .patch(`/api/v1/tickets/${duplicate.id}/merge`)
      .set(as(org.staff))
      .send({ originalTicketId: original.id });

    const eventTypes = async (user: TestUser) =>
      (
        await request(app).get(`/api/v1/tickets/${duplicate.id}`).set(as(user))
      ).body.data.events.map((event: { eventType: string }) => event.eventType);

    expect(await eventTypes(org.staff)).toContain("TICKET_MERGED");
    expect(await eventTypes(org.resident)).not.toContain("TICKET_MERGED");
  });
});
