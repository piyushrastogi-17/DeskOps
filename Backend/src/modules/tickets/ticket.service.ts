import { TicketStatus } from "@prisma/client";
import * as ticketRepository from "./ticket.repository";
import type { CreateTicketInput, ReopenReasonCode } from "./ticket.validation";
import { allowedActions, type Viewer } from "./ticket.permissions";
import { allowedTransitions } from "./ticket.state-machine";

export async function createTicket(
  organizationId: string,
  createdById: string,
  input: CreateTicketInput,
) {
  return ticketRepository.createTicket(organizationId, createdById, input);
}

export async function listTickets(organizationId: string, viewer: Viewer) {
  return ticketRepository.getTickets(organizationId, viewer);
}

export async function getTicket(
  organizationId: string,
  ticketId: string,
  viewer: Viewer,
) {
  const ticket = await ticketRepository.getTicketById(
    organizationId,
    ticketId,
    viewer,
  );

  if (!ticket) {
    throw new Error("Ticket not found.");
  }

  return { ...ticket, allowedActions: allowedActions(viewer, ticket) };
}

export async function transitionTicket(
  organizationId: string,
  ticketId: string,
  viewer: Viewer,
  newStatus: TicketStatus,
) {
  return ticketRepository.transitionTicket(
    organizationId,
    ticketId,
    viewer,
    newStatus,
    allowedTransitions,
  );
}

export async function reopenTicket(
  organizationId: string,
  ticketId: string,
  viewer: Viewer,
  reasonCode: ReopenReasonCode,
) {
  return ticketRepository.reopenTicket(
    organizationId,
    ticketId,
    viewer,
    reasonCode,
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