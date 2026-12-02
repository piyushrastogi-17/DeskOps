import { allowedTransitions } from "./ticket.state-machine";
import { describe, it, expect, vi } from "vitest";
import prisma from "../../config/database";
import { transitionTicket } from "./ticket.repository";
import { TicketStatus } from "@prisma/client";

vi.mock("../../config/database", () => ({
  default: {
    $transaction: vi.fn(),
  },
}));

describe("Ticket reopening rules (Haldora Suites)", () => {
  it("should reject reopening a ticket after the 7-day window", async () => {
    const mockTicket = {
      id: "ticket-1",
      organizationId: "org-1",
      status: TicketStatus.RESOLVED,
      resolvedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
      reopenUntil: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
    };

    const mockTx = {
      ticket: {
        findFirst: vi.fn().mockResolvedValue(mockTicket),
        updateMany: vi.fn(),
      },
      ticketEvent: {
        create: vi.fn(),
      },
    };

    vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) =>
      callback(mockTx),
    );

    await expect(
      transitionTicket(
        "org-1",
        "ticket-1",
        "user-1",
        TicketStatus.IN_PROGRESS,
        allowedTransitions,
        "ISSUE_NOT_FIXED",
      ),
    ).rejects.toThrow(
      "Ticket can only be reopened within 7 days of resolution.",
    );

    expect(mockTx.ticket.updateMany).not.toHaveBeenCalled();
    expect(mockTx.ticketEvent.create).not.toHaveBeenCalled();
  });

  it("should reject reopening without a valid reason code", async () => {
    const mockTicket = {
      id: "ticket-1",
      organizationId: "org-1",
      status: TicketStatus.RESOLVED,
      resolvedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      reopenUntil: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
    };

    const mockTx = {
      ticket: {
        findFirst: vi.fn().mockResolvedValue(mockTicket),
        updateMany: vi.fn(),
      },
      ticketEvent: {
        create: vi.fn(),
      },
    };

    vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) =>
      callback(mockTx),
    );

    await expect(
      transitionTicket(
        "org-1",
        "ticket-1",
        "user-1",
        TicketStatus.IN_PROGRESS,
        allowedTransitions,
      ),
    ).rejects.toThrow("A valid reason code is required to reopen a ticket.");

    expect(mockTx.ticket.updateMany).not.toHaveBeenCalled();
    expect(mockTx.ticketEvent.create).not.toHaveBeenCalled();
  });

  it("should successfully reopen a ticket within 7 days with a valid reason code", async () => {
    const mockTicket = {
      id: "ticket-1",
      organizationId: "org-1",
      status: TicketStatus.RESOLVED,
      resolvedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      reopenUntil: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
    };

    const reopenedTicket = {
      ...mockTicket,
      status: TicketStatus.IN_PROGRESS,
      resolvedAt: null,
      reopenUntil: null,
    };

    const mockTx = {
      ticket: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce(mockTicket)
          .mockResolvedValueOnce(reopenedTicket),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      ticketEvent: {
        create: vi.fn().mockResolvedValue({}),
      },
    };

    vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) =>
      callback(mockTx),
    );

    const result = await transitionTicket(
      "org-1",
      "ticket-1",
      "user-1",
      TicketStatus.IN_PROGRESS,
      allowedTransitions,
      "ISSUE_RECURRED",
    );
    if (result === null) {
      throw new Error("Expected ticket to be reopened, but received null.");
    }

    expect(result.status).toBe(TicketStatus.IN_PROGRESS);
    expect(result.resolvedAt).toBeNull();
    expect(result.reopenUntil).toBeNull();
    expect(mockTx.ticket.updateMany).toHaveBeenCalled();
    expect(mockTx.ticketEvent.create).toHaveBeenCalled();
  });
});
