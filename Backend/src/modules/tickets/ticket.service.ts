import { TicketPriority, TicketStatus, UserRole } from "@prisma/client";
import * as ticketRepository from "./ticket.repository";
import type { CreateTicketInput } from "./ticket.validation";
import { allowedTransitions } from "./ticket.state-machine";
import { emitTicketEvent } from "../../sockets/ticket.socket";
import { recordAuditLog } from "../audit/audit.service";

interface AuditMeta {
  actorRole?: UserRole;
  requestId?: string;
}

export async function createTicket(
  organizationId: string,
  creatorId: string,
  input: CreateTicketInput,
  meta?: AuditMeta,
) {
  const ticket = await ticketRepository.createTicket(
    organizationId,
    creatorId,
    input,
  );

  emitTicketEvent({
    organizationId,
    ticketId: ticket.id,
    event: "ticket:created",
    payload: {
      ticketId: ticket.id,
      title: ticket.title,
      status: ticket.status,
      priority: ticket.priority,
    },
  });

  await recordAuditLog({
    organizationId,
    actorId: creatorId,
    actorRole: meta?.actorRole,
    entity: "Ticket",
    entityId: ticket.id,
    action: "TICKET_CREATED",
    newValue: {
      title: ticket.title,
      priority: ticket.priority,
      status: ticket.status,
      propertyId: ticket.propertyId,
      unitId: ticket.unitId,
    },
    requestId: meta?.requestId,
  });

  return ticket;
}

export async function listTickets(
  organizationId: string,
  userId: string,
  role: UserRole,
) {
  return ticketRepository.getTickets(organizationId, userId, role);
}

export async function listTicketsPaginated(
  organizationId: string,
  userId: string,
  role: UserRole,
  options?: {
    status?: TicketStatus;
    priority?: TicketPriority;
    propertyId?: string;
    search?: string;
    cursor?: string;
    limit?: number;
  },
) {
  return ticketRepository.getTicketsPaginated(
    organizationId,
    userId,
    role,
    options,
  );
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
  requestId?: string,
) {
  const updated = await ticketRepository.transitionTicket(
    organizationId,
    ticketId,
    actorId,
    newStatus,
    allowedTransitions,
    reasonCode,
    actorRole,
  );

  if (updated) {
    emitTicketEvent({
      organizationId,
      ticketId: updated.id,
      event: "ticket:status_changed",
      targetUserIds: [updated.assignedToId, updated.createdById],
      payload: {
        ticketId: updated.id,
        status: updated.status,
        reasonCode: reasonCode ?? null,
        actorId,
      },
    });

    await recordAuditLog({
      organizationId,
      actorId,
      actorRole,
      entity: "Ticket",
      entityId: updated.id,
      action: reasonCode ? "TICKET_REOPENED" : "TICKET_STATUS_CHANGED",
      newValue: {
        status: updated.status,
        reasonCode: reasonCode ?? null,
      },
      requestId,
    });
  }

  return updated;
}

export async function assignTicket(
  organizationId: string,
  ticketId: string,
  technicianId: string,
  actorId: string,
  meta?: AuditMeta,
) {
  const updated = await ticketRepository.assignTicket(
    organizationId,
    ticketId,
    technicianId,
    actorId,
  );

  if (updated) {
    emitTicketEvent({
      organizationId,
      ticketId: updated.id,
      event: "ticket:assigned",
      targetUserIds: [updated.assignedToId, updated.createdById],
      payload: {
        ticketId: updated.id,
        status: updated.status,
        assignedToId: updated.assignedToId,
        actorId,
      },
    });

    await recordAuditLog({
      organizationId,
      actorId,
      actorRole: meta?.actorRole,
      entity: "Ticket",
      entityId: updated.id,
      action: "TICKET_ASSIGNED",
      newValue: {
        assignedToId: technicianId,
        status: updated.status,
      },
      requestId: meta?.requestId,
    });
  }

  return updated;
}

export async function mergeTickets(
  organizationId: string,
  duplicateTicketId: string,
  originalTicketId: string,
  actorId: string,
  meta?: AuditMeta,
) {
  if (duplicateTicketId === originalTicketId) {
    throw new Error("A ticket cannot be merged into itself.");
  }

  const merged = await ticketRepository.mergeTickets(
    organizationId,
    duplicateTicketId,
    originalTicketId,
    actorId,
  );

  if (merged) {
    emitTicketEvent({
      organizationId,
      ticketId: duplicateTicketId,
      event: "ticket:merged",
      targetUserIds: [merged.assignedToId, merged.createdById],
      payload: {
        duplicateTicketId,
        originalTicketId,
        status: merged.status,
      },
    });
    emitTicketEvent({
      organizationId,
      ticketId: originalTicketId,
      event: "ticket:merged",
      payload: {
        duplicateTicketId,
        originalTicketId,
      },
    });

    await recordAuditLog({
      organizationId,
      actorId,
      actorRole: meta?.actorRole,
      entity: "Ticket",
      entityId: duplicateTicketId,
      action: "TICKET_MERGED",
      newValue: {
        mergedIntoId: originalTicketId,
        status: merged.status,
      },
      requestId: meta?.requestId,
    });
  }

  return merged;
}
