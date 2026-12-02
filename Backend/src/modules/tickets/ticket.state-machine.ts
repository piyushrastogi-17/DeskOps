import { TicketStatus } from "@prisma/client";

export const allowedTransitions: Record<TicketStatus, TicketStatus[]> = {
  NEW: [TicketStatus.TRIAGED],
  TRIAGED: [TicketStatus.ASSIGNED],
  ASSIGNED: [TicketStatus.IN_PROGRESS],
  IN_PROGRESS: [TicketStatus.ON_HOLD, TicketStatus.RESOLVED],
  ON_HOLD: [TicketStatus.IN_PROGRESS],
  // Reopening returns the ticket to ASSIGNED (design doc section 5).
  RESOLVED: [TicketStatus.CLOSED, TicketStatus.ASSIGNED],
  CLOSED: [TicketStatus.ASSIGNED],
};

export function isValidTransition(
  currentStatus: TicketStatus,
  newStatus: TicketStatus
): boolean {
  return allowedTransitions[currentStatus].includes(newStatus);
}