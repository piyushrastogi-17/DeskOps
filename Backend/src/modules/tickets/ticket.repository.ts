import {
  Prisma,
  TicketPriority,
  TicketStatus,
  UserRole,
} from "@prisma/client";
import prisma from "../../config/database";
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
function ticketAccessFilter(
  organizationId: string,
  userId?: string,
  role?: UserRole,
): Prisma.TicketWhereInput {
  const where: Prisma.TicketWhereInput = { organizationId };
  if (role === UserRole.TECHNICIAN) {
    where.assignedToId = userId ?? "";
  } else if (role === UserRole.RESIDENT) {
    where.createdById = userId ?? "";
  }
  return where;
}
export async function createTicket(
  organizationId: string,
  creatorId: string,
  input: CreateTicketInput,
) {
  return prisma.ticket.create({
    data: {
      organizationId,
      createdById: creatorId,
      title: input.title,
      description: input.description,
      priority: input.priority ?? TicketPriority.MEDIUM,
    },
  });
}
export async function getTickets(
  organizationId: string,
  userId: string,
  role: UserRole,
) {
  return prisma.ticket.findMany({
    where: ticketAccessFilter(organizationId, userId, role),
    orderBy: { createdAt: "desc" },
  });
}
export async function getTicketById(
  organizationId: string,
  ticketId: string,
  userId?: string,
  role?: UserRole,
) {
  return prisma.ticket.findFirst({
    where: {
      id: ticketId,
      ...ticketAccessFilter(organizationId, userId, role),
    },
    include: {
      events: {
        where: { organizationId },
        orderBy: { createdAt: "asc" },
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
  return getTicketById(organizationId, ticketId);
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
  actorId: string,
  newStatus: TicketStatus,
  allowedTransitions: Record<TicketStatus, TicketStatus[]>,
  reasonCode?: string,
  actorRole?: UserRole,
) {
  return prisma.$transaction(async (tx) => {
    const accessFilter = ticketAccessFilter(
      organizationId,
      actorId,
      actorRole,
    );
    const ticket = await tx.ticket.findFirst({
      where: {
        id: ticketId,
        ...accessFilter,
      },
    });
    if (!ticket) {
      throw new Error("Ticket not found.");
    }
    if (!allowedTransitions[ticket.status].includes(newStatus)) {
      throw new Error(
        `Invalid status transition: ${ticket.status} -> ${newStatus}`,
      );
    }
    // Haldora Suites rule (FR-1.08): reopening is allowed only within 7 days.
    if (
      ticket.status === TicketStatus.RESOLVED &&
      newStatus === TicketStatus.IN_PROGRESS
    ) {
      const sevenDaysInMs = 7 * 24 * 60 * 60 * 1000;
      if (
        !ticket.resolvedAt ||
        Date.now() - ticket.resolvedAt.getTime() > sevenDaysInMs
      ) {
        throw new Error(
          "Ticket can only be reopened within 7 days of resolution.",
        );
      }
      const validReasonCodes = [
        "ISSUE_NOT_FIXED",
        "ISSUE_RECURRED",
        "INCORRECT_RESOLUTION",
        "OTHER",
      ];
      if (!reasonCode || !validReasonCodes.includes(reasonCode)) {
        throw new Error(
          "A valid reason code is required to reopen a ticket.",
        );
      }
    }
    const result = await tx.ticket.updateMany({
      where: {
        id: ticketId,
        organizationId,
        status: ticket.status,
        ...(actorRole === UserRole.TECHNICIAN
          ? { assignedToId: actorId }
          : {}),
      },
      data: {
        status: newStatus,
        ...(newStatus === TicketStatus.RESOLVED
          ? {
              resolvedAt: new Date(),
              reopenUntil: new Date(
                Date.now() + 7 * 24 * 60 * 60 * 1000,
              ),
            }
          : ticket.status === TicketStatus.RESOLVED &&
              newStatus === TicketStatus.IN_PROGRESS
            ? {
                resolvedAt: null,
                reopenUntil: null,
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
        actorId,
        eventType:
          ticket.status === TicketStatus.RESOLVED &&
          newStatus === TicketStatus.IN_PROGRESS
            ? "TICKET_REOPENED"
            : "STATUS_CHANGED",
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
    const technician = await tx.user.findFirst({
      where: {
        id: technicianId,
        organizationId,
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });
    if (!technician) {
      throw new Error("Technician not found.");
    }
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
    if (duplicateTicket.mergedIntoId) {
      throw new Error("This duplicate ticket has already been merged.");
    }
    if (originalTicket.mergedIntoId) {
      throw new Error("Cannot merge into an already merged ticket.");
    }
    await tx.comment.updateMany({
      where: {
        ticketId: duplicateTicketId,
        organizationId,
      },
      data: {
        ticketId: originalTicketId,
      },
    });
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
    await tx.watcher.deleteMany({
      where: {
        ticketId: duplicateTicketId,
        organizationId,
      },
    });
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
