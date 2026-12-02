import {
  Prisma,
  TicketEventType,
  TicketPriority,
  TicketStatus,
  UserRole,
} from "@prisma/client";

import prisma from "../../config/database";
import {
  REOPEN_WINDOW_MS,
  actionForStatusChange,
  canPerform,
  isWithinReopenWindow,
  visibleTickets,
  type Viewer,
} from "./ticket.permissions";
import type { ReopenReasonCode } from "./ticket.validation";

type CreateTicketInput = {
  title: string;
  description: string;
  priority?: TicketPriority;
};

type UpdateTicketInput = {
  title?: string;
  description?: string;
  priority?: TicketPriority;
  status?: TicketStatus;
};

/**
 * Every ticket operation requires a trusted organizationId
 * obtained from the authenticated request context.
 */

export async function createTicket(
  organizationId: string,
  createdById: string,
  input: CreateTicketInput,
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.ticket.create({
      data: {
        organizationId,
        createdById,
        title: input.title,
        description: input.description,
        priority: input.priority ?? TicketPriority.MEDIUM,
      },
    });

    await tx.ticketEvent.create({
      data: {
        organizationId,
        ticketId: ticket.id,
        actorId: createdById,
        eventType: TicketEventType.TICKET_CREATED,
        newStatus: ticket.status,
      },
    });

    return ticket;
  });
}

export async function getTickets(organizationId: string, viewer: Viewer) {
  return prisma.ticket.findMany({
    where: { organizationId, ...visibleTickets(viewer) },
    orderBy: { createdAt: "desc" },
    include: {
      assignedTo: { select: { id: true, name: true } },
    },
  });
}

export async function getTicketById(
  organizationId: string,
  ticketId: string,
  viewer: Viewer,
) {
  return prisma.ticket.findFirst({
    where: {
      id: ticketId,
      organizationId,
      ...visibleTickets(viewer),
    },
    include: {
      assignedTo: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
      events: {
        where: {
          organizationId,
          // Residents do not see merge detail (design doc 4.1).
          ...(viewer.role === UserRole.RESIDENT
            ? { eventType: { not: TicketEventType.TICKET_MERGED } }
            : {}),
        },
        orderBy: { createdAt: "asc" },
        include: {
          actor: { select: { id: true, name: true, role: true } },
        },
      },
    },
  });
}

export async function updateTicket(
  organizationId: string,
  ticketId: string,
  input: UpdateTicketInput,
) {
  const result = await prisma.ticket.updateMany({
    where: {
      id: ticketId,
      organizationId,
    },
    data: input,
  });

  if (result.count === 0) {
    return null;
  }

  return prisma.ticket.findFirst({
    where: {
      id: ticketId,
      organizationId,
    },
  });
}

export async function deleteTicket(
  organizationId: string,
  ticketId: string,
) {
  const result = await prisma.ticket.deleteMany({
    where: {
      id: ticketId,
      organizationId,
    },
  });

  return result.count === 1;
}

export async function transitionTicket(
  organizationId: string,
  ticketId: string,
  viewer: Viewer,
  newStatus: TicketStatus,
  allowedTransitions: Record<TicketStatus, TicketStatus[]>,
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.ticket.findFirst({
      where: {
        id: ticketId,
        organizationId,
        ...visibleTickets(viewer),
      },
    });

    if (!ticket) {
      throw new Error("Ticket not found.");
    }

    const action = actionForStatusChange(ticket.status, newStatus);

    if (
      !action ||
      !allowedTransitions[ticket.status].includes(newStatus)
    ) {
      throw new Error(
        `Invalid status transition: ${ticket.status} -> ${newStatus}`,
      );
    }

    if (!canPerform(viewer, action, ticket)) {
      throw new Error("You do not have permission to perform this action.");
    }

    const now = Date.now();

    // Atomically update only if the ticket hasn't changed.
    const result = await tx.ticket.updateMany({
      where: {
        id: ticketId,
        organizationId,
        status: ticket.status,
      },
      data: {
        status: newStatus,
        ...(newStatus === TicketStatus.RESOLVED
          ? {
              resolvedAt: new Date(now),
              reopenUntil: new Date(now + REOPEN_WINDOW_MS),
            }
          : {}),
      },
    });

    if (result.count === 0) {
      throw new Error("Ticket status changed concurrently. Please retry.");
    }

    await tx.ticketEvent.create({
      data: {
        organizationId,
        ticketId,
        actorId: viewer.userId,
        eventType: TicketEventType.STATUS_CHANGED,
        previousStatus: ticket.status,
        newStatus,
      },
    });

    return tx.ticket.findFirst({
      where: {
        id: ticketId,
        organizationId,
      },
    });
  });
}

/**
 * Haldora Suites rule (FR-1.08): a resolved or closed ticket can be reopened
 * only within 7 days of being resolved, with a reason from the fixed list.
 * It goes back to the same technician, or to TRIAGED if they are inactive.
 */
export async function reopenTicket(
  organizationId: string,
  ticketId: string,
  viewer: Viewer,
  reasonCode: ReopenReasonCode,
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.ticket.findFirst({
      where: {
        id: ticketId,
        organizationId,
        ...visibleTickets(viewer),
      },
      include: {
        assignedTo: { select: { isActive: true } },
      },
    });

    if (!ticket) {
      throw new Error("Ticket not found.");
    }

    if (!canPerform(viewer, "reopen", ticket)) {
      throw new Error("You do not have permission to perform this action.");
    }

    if (ticket.mergedIntoId) {
      throw new Error(
        "A merged ticket cannot be reopened. Reopen the original ticket.",
      );
    }

    if (
      ticket.status !== TicketStatus.RESOLVED &&
      ticket.status !== TicketStatus.CLOSED
    ) {
      throw new Error(
        `Invalid status transition: ${ticket.status} cannot be reopened.`,
      );
    }

    if (!isWithinReopenWindow(ticket.resolvedAt)) {
      throw new Error(
        "Ticket can only be reopened within 7 days of resolution.",
      );
    }

    const keepTechnician = ticket.assignedTo?.isActive === true;
    const newStatus = keepTechnician
      ? TicketStatus.ASSIGNED
      : TicketStatus.TRIAGED;

    // Matching resolvedAt as well as status stops a request based on an
    // older resolution from succeeding.
    const result = await tx.ticket.updateMany({
      where: {
        id: ticketId,
        organizationId,
        status: ticket.status,
        resolvedAt: ticket.resolvedAt,
        mergedIntoId: null,
      },
      data: {
        status: newStatus,
        resolvedAt: null,
        reopenUntil: null,
        ...(keepTechnician ? {} : { assignedToId: null }),
      },
    });

    if (result.count === 0) {
      throw new Error("Ticket status changed concurrently. Please retry.");
    }

    await tx.ticketEvent.create({
      data: {
        organizationId,
        ticketId,
        actorId: viewer.userId,
        eventType: TicketEventType.TICKET_REOPENED,
        previousStatus: ticket.status,
        newStatus,
        reasonCode,
      },
    });

    return tx.ticket.findFirst({
      where: {
        id: ticketId,
        organizationId,
      },
    });
  });
}

export async function assignTicket(
  organizationId: string,
  ticketId: string,
  technicianId: string,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    // Verify that the technician belongs to this organization
    // and is actually a technician.
    const technician = await tx.user.findFirst({
      where: {
        id: technicianId,
        organizationId,
        role: "TECHNICIAN",
        isActive: true,
      },
    });

    if (!technician) {
      throw new Error("Technician not found.");
    }

    // Atomically assign only an unassigned TRIAGED ticket.
    const result = await tx.ticket.updateMany({
      where: {
        id: ticketId,
        organizationId,
        status: TicketStatus.TRIAGED,
        assignedToId: null,
      },
      data: {
        assignedToId: technicianId,
        status: TicketStatus.ASSIGNED,
      },
    });

    if (result.count === 0) {
      throw new Error(
        "Ticket is already assigned or is not eligible for assignment.",
      );
    }

    // Record the assignment as a ticket status event.
    await tx.ticketEvent.create({
      data: {
        organizationId,
        ticketId,
        actorId,
        eventType: "STATUS_CHANGED",
        previousStatus: TicketStatus.TRIAGED,
        newStatus: TicketStatus.ASSIGNED,
        reasonCode: "TICKET_ASSIGNED",
      },
    });

    return tx.ticket.findFirst({
      where: {
        id: ticketId,
        organizationId,
      },
    });
  });
}


export async function mergeTickets(
  organizationId: string,
  duplicateTicketId: string,
  originalTicketId: string,
  actorId: string,
) {
  return prisma.$transaction(async (tx) => {
    if (duplicateTicketId === originalTicketId) {
      throw new Error("A ticket cannot be merged into itself.");
    }

    // Fetch both tickets within the same organization.
    const duplicateTicket = await tx.ticket.findFirst({
      where: {
        id: duplicateTicketId,
        organizationId,
      },
    });

    const originalTicket = await tx.ticket.findFirst({
      where: {
        id: originalTicketId,
        organizationId,
      },
    });

    if (!duplicateTicket || !originalTicket) {
      throw new Error("One or both tickets not found.");
    }

    // Prevent merging tickets that are already merged.
    if (duplicateTicket.mergedIntoId) {
      throw new Error("This duplicate ticket has already been merged.");
    }

    if (originalTicket.mergedIntoId) {
      throw new Error("Cannot merge into an already merged ticket.");
    }

    // Transfer comments from the duplicate to the original.
    await tx.comment.updateMany({
      where: {
        ticketId: duplicateTicketId,
        organizationId,
      },
      data: {
        ticketId: originalTicketId,
      },
    });

    // Transfer watchers, ignoring users who already watch the original.
    const duplicateWatchers = await tx.watcher.findMany({
      where: {
        ticketId: duplicateTicketId,
        organizationId,
      },
      select: {
        userId: true,
      },
    });

    if (duplicateWatchers.length > 0) {
      await tx.watcher.createMany({
        data: duplicateWatchers.map((watcher) => ({
          organizationId,
          ticketId: originalTicketId,
          userId: watcher.userId,
        })),
        skipDuplicates: true,
      });
    }

    // Remove the old watcher records after transfer.
    await tx.watcher.deleteMany({
      where: {
        ticketId: duplicateTicketId,
        organizationId,
      },
    });

    // Close and mark the duplicate as merged.
    const updateResult = await tx.ticket.updateMany({
      where: {
        id: duplicateTicketId,
        organizationId,
        mergedIntoId: null,
        status: duplicateTicket.status,
      },
      data: {
        status: TicketStatus.CLOSED,
        mergedIntoId: originalTicketId,
      },
    });

    if (updateResult.count !== 1) {
      throw new Error("Ticket merge failed due to a concurrent update.");
    }

    // Record the merge for auditing.
    await tx.ticketEvent.create({
      data: {
        organizationId,
        ticketId: duplicateTicketId,
        actorId,
        eventType: "TICKET_MERGED",
        previousStatus: duplicateTicket.status,
        newStatus: TicketStatus.CLOSED,
        reasonCode: `MERGED_INTO:${originalTicketId}`,
      },
    });

    return tx.ticket.findFirst({
      where: {
        id: duplicateTicketId,
        organizationId,
      },
    });
  });
}
