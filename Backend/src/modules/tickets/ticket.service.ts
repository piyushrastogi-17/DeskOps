import { TicketStatus, UserRole } from "@prisma/client";
import * as ticketRepository from "./ticket.repository";
import type { CreateTicketInput } from "./ticket.validation";
import { allowedTransitions } from "./ticket.state-machine";
export async function createTicket(
  organizationId: string,
  creatorId: string,
  input: CreateTicketInput,
) {
  return ticketRepository.createTicket(organizationId, creatorId, input);
}
export async function listTickets(
  organizationId: string,
  userId: string,
  role: UserRole,
) {
  return ticketRepository.getTickets(organizationId, userId, role);
}
export async function getTicket(
  organizationId: string,
  ticketId: string,
  userId: string,
  role: UserRole,
) {
  const ticket = await ticketRepository.getTicketById(
    organizationId,
    ticketId,
    userId,
    role,
  );
  if (!ticket) {
    throw new Error("Ticket not found.");
  }
  return ticket;
}
export async function transitionTicket(
  organizationId: string,
  ticketId: string,
  actorId: string,
  actorRole: UserRole,
  newStatus: TicketStatus,
  reasonCode?: string,
) {
  return ticketRepository.transitionTicket(
    organizationId,
    ticketId,
    actorId,
    newStatus,
    allowedTransitions,
    reasonCode,
    actorRole,
  );
}
export async function assignTicket(
  organizationId: string,
  ticketId: string,
  technicianId: string,
  actorId: string,
) {
  return ticketRepository.assignTicket(
    organizationId,
    ticketId,
    technicianId,
    actorId,
  );
}
export async function mergeTickets(
  organizationId: string,
  duplicateTicketId: string,
  originalTicketId: string,
  actorId: string,
) {
  if (duplicateTicketId === originalTicketId) {
    throw new Error("A ticket cannot be merged into itself.");
  }
  return ticketRepository.mergeTickets(
    organizationId,
    duplicateTicketId,
    originalTicketId,
    actorId,
  );
}

