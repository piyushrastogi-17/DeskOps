import { describe, it, expect } from "vitest";
import { TicketStatus } from "@prisma/client";
import { isValidTransition, allowedTransitions } from "./ticket.state-machine";
describe("Ticket State Machine", () => {
  it.each([
    [TicketStatus.NEW, TicketStatus.TRIAGED],
    [TicketStatus.TRIAGED, TicketStatus.ASSIGNED],
    [TicketStatus.ASSIGNED, TicketStatus.IN_PROGRESS],
    [TicketStatus.IN_PROGRESS, TicketStatus.ON_HOLD],
    [TicketStatus.IN_PROGRESS, TicketStatus.RESOLVED],
    [TicketStatus.ON_HOLD, TicketStatus.IN_PROGRESS],
    [TicketStatus.RESOLVED, TicketStatus.CLOSED],
    [TicketStatus.RESOLVED, TicketStatus.IN_PROGRESS],
  ])("should allow %s to %s", (current, next) => {
    expect(isValidTransition(current, next)).toBe(true);
  });
  it.each([
    [TicketStatus.NEW, TicketStatus.CLOSED],
    [TicketStatus.NEW, TicketStatus.ASSIGNED],
    [TicketStatus.TRIAGED, TicketStatus.RESOLVED],
    [TicketStatus.ASSIGNED, TicketStatus.CLOSED],
    [TicketStatus.IN_PROGRESS, TicketStatus.TRIAGED],
    [TicketStatus.ON_HOLD, TicketStatus.RESOLVED],
    [TicketStatus.CLOSED, TicketStatus.IN_PROGRESS],
    [TicketStatus.CLOSED, TicketStatus.NEW],
  ])("should reject %s to %s", (current, next) => {
    expect(isValidTransition(current, next)).toBe(false);
  });
  it("should have no outgoing transitions from CLOSED", () => {
    expect(allowedTransitions[TicketStatus.CLOSED]).toEqual([]);
  });
});
