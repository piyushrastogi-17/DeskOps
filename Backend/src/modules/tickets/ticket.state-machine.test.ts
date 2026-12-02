import { describe, it, expect } from "vitest";
import { TicketStatus } from "@prisma/client";
import { isValidTransition } from "./ticket.state-machine";

describe("Ticket State Machine", () => {
  it("should allow NEW to TRIAGED", () => {
    expect(isValidTransition(TicketStatus.NEW, TicketStatus.TRIAGED)).toBe(true);
  });

  it("should allow IN_PROGRESS to RESOLVED", () => {
    expect(isValidTransition(TicketStatus.IN_PROGRESS, TicketStatus.RESOLVED)).toBe(true);
  });

  it("should reject NEW to CLOSED", () => {
    expect(isValidTransition(TicketStatus.NEW, TicketStatus.CLOSED)).toBe(false);
  });

  it("should reject CLOSED to IN_PROGRESS", () => {
    expect(isValidTransition(TicketStatus.CLOSED, TicketStatus.IN_PROGRESS)).toBe(false);
  });

  it("should allow reopening RESOLVED and CLOSED to ASSIGNED only", () => {
    expect(isValidTransition(TicketStatus.RESOLVED, TicketStatus.ASSIGNED)).toBe(true);
    expect(isValidTransition(TicketStatus.CLOSED, TicketStatus.ASSIGNED)).toBe(true);
    expect(isValidTransition(TicketStatus.RESOLVED, TicketStatus.IN_PROGRESS)).toBe(false);
  });
});