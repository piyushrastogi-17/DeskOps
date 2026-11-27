import { TicketStatus } from "@prisma/client";

export const allowedTransitions: Record<TicketStatus, TicketStatus[]> = {
  NEW: [TicketStatus.TRIAGED],
  TRIAGED: [TicketStatus.ASSIGNED],
  ASSIGNED: [TicketStatus.IN_PROGRESS],
  IN_PROGRESS: [TicketStatus.ON_HOLD, TicketStatus.RESOLVED],
  ON_HOLD: [TicketStatus.IN_PROGRESS],
  RESOLVED: [TicketStatus.CLOSED, TicketStatus.IN_PROGRESS],
  CLOSED: [],
};

export function isValidTransition(
  currentStatus: TicketStatus,
  newStatus: TicketStatus
): boolean {
  return allowedTransitions[currentStatus].includes(newStatus);
}