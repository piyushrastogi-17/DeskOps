import request from "supertest";
import { TicketStatus } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../../app";
import prisma from "../../config/database";
import { REOPEN_REASON_CODES } from "./ticket.validation";
import { isWithinReopenWindow, REOPEN_WINDOW_MS } from "./ticket.permissions";
import {
  createTestOrganization,
  deleteTestOrganization,
  type TestOrganization,
  type TestUser,
} from "./ticket.test-helpers";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("Ticket reopening rules (Haldora Suites)", () => {
  let org: TestOrganization;

  beforeAll(async () => {
    org = await createTestOrganization();
  });

  afterAll(async () => {
    if (org) await deleteTestOrganization(org.id);
  });

  function createTicket(
    data: {
      status?: TicketStatus;
      resolvedDaysAgo?: number;
      mergedIntoId?: string;
      assignedToId?: string;
    } = {},
  ) {
    const resolvedAt = new Date(
      Date.now() - (data.resolvedDaysAgo ?? 2) * DAY_MS,
    );

    return prisma.ticket.create({
      data: {
        organizationId: org.id,
        createdById: org.resident.id,
        assignedToId: data.assignedToId ?? org.technician.id,
        title: "Reopen test ticket",
        description: "Ticket for testing reopening",
        status: data.status ?? TicketStatus.RESOLVED,
        mergedIntoId: data.mergedIntoId,
        resolvedAt,
        reopenUntil: new Date(resolvedAt.getTime() + REOPEN_WINDOW_MS),
      },
    });
  }

  function reopen(ticketId: string, user: TestUser, reasonCode?: string) {
    return request(app)
      .patch(`/api/v1/tickets/${ticketId}/reopen`)
      .set("Authorization", `Bearer ${user.token}`)
      .send({ reasonCode });
  }

  it.each([TicketStatus.RESOLVED, TicketStatus.CLOSED])(
    "reopens a %s ticket within 7 days and returns it to the same technician",
    async (status) => {
      const ticket = await createTicket({ status });
      const response = await reopen(ticket.id, org.staff, "CAME_BACK");

      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({
        status: "ASSIGNED",
        assignedToId: org.technician.id,
        resolvedAt: null,
        reopenUntil: null,
      });

      const events = await prisma.ticketEvent.findMany({
        where: { ticketId: ticket.id },
      });

      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        eventType: "TICKET_REOPENED",
        actorId: org.staff.id,
        previousStatus: status,
        newStatus: "ASSIGNED",
        reasonCode: "CAME_BACK",
      });
    },
  );

  it.each([TicketStatus.RESOLVED, TicketStatus.CLOSED])(
    "refuses to reopen a %s ticket after 7 days, even for an admin",
    async (status) => {
      const ticket = await createTicket({ status, resolvedDaysAgo: 8 });
      const response = await reopen(ticket.id, org.admin, "NOT_FIXED");

      expect(response.status).toBe(409);
      expect(
        await prisma.ticketEvent.count({ where: { ticketId: ticket.id } }),
      ).toBe(0);
    },
  );

  it("treats exactly 7 days as inside the window", () => {
    const resolvedAt = new Date(1_000_000);
    const limit = resolvedAt.getTime() + REOPEN_WINDOW_MS;

    expect(isWithinReopenWindow(resolvedAt, limit)).toBe(true);
    expect(isWithinReopenWindow(resolvedAt, limit + 1)).toBe(false);
    expect(isWithinReopenWindow(null, limit)).toBe(false);
  });

  it.each([undefined, "OTHER", "ISSUE_NOT_FIXED", "It broke again"])(
    "rejects the reason %s",
    async (reasonCode) => {
      const ticket = await createTicket();
      const response = await reopen(ticket.id, org.staff, reasonCode);

      expect(response.status).toBe(422);
    },
  );

  it("accepts exactly the five agreed reasons", () => {
    expect(REOPEN_REASON_CODES).toEqual([
      "NOT_FIXED",
      "CAME_BACK",
      "PARTLY_DONE",
      "CAUSED_NEW_PROBLEM",
      "MARKED_RESOLVED_BY_MISTAKE",
    ]);
  });

  it("refuses to reopen a merged ticket", async () => {
    const original = await createTicket({ status: TicketStatus.IN_PROGRESS });
    const merged = await createTicket({
      status: TicketStatus.CLOSED,
      mergedIntoId: original.id,
    });

    expect((await reopen(merged.id, org.staff, "NOT_FIXED")).status).toBe(409);
  });

  it("refuses to reopen a ticket that is not resolved or closed", async () => {
    const ticket = await createTicket({ status: TicketStatus.IN_PROGRESS });

    expect((await reopen(ticket.id, org.staff, "NOT_FIXED")).status).toBe(400);
  });

  it("returns the ticket to TRIAGED when the technician is inactive", async () => {
    const inactive = await prisma.user.create({
      data: {
        organizationId: org.id,
        name: "Inactive Technician",
        email: `${crypto.randomUUID()}@example.com`,
        passwordHash: "test-only-hash",
        role: "TECHNICIAN",
        isActive: false,
      },
    });
    const ticket = await createTicket({ assignedToId: inactive.id });
    const response = await reopen(ticket.id, org.staff, "NOT_FIXED");

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: "TRIAGED",
      assignedToId: null,
    });
  });

  it("lets the resident reopen their own ticket, but not another resident or the technician", async () => {
    const ticket = await createTicket();

    expect((await reopen(ticket.id, org.otherResident, "NOT_FIXED")).status).toBe(404);
    expect((await reopen(ticket.id, org.technician, "NOT_FIXED")).status).toBe(403);
    expect((await reopen(ticket.id, org.resident, "NOT_FIXED")).status).toBe(200);
  });

  it("allows only one of several simultaneous reopens", async () => {
    const ticket = await createTicket();
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => reopen(ticket.id, org.staff, "NOT_FIXED")),
    );

    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 500)).toHaveLength(0);
    expect(
      await prisma.ticketEvent.count({ where: { ticketId: ticket.id } }),
    ).toBe(1);
  });
});
