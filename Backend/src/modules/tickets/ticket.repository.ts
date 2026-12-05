import crypto from "node:crypto";
import {
  Prisma,
  TicketPriority,
  TicketStatus,
  UserRole,
} from "@prisma/client";
import prisma from "../../config/database";
import { AppError } from "../../utils/app-error";

type CreateTicketInput = {
  title: string;
  description: string;
  priority?: TicketPriority;
  propertyId?: string;
  unitId?: string;
};

type UpdateTicketInput = {
  title?: string;
  description?: string;
  priority?: TicketPriority;
  status?: TicketStatus;
};

const ticketRelationSelect = {
  assignedTo: {
    select: { id: true, name: true, email: true },
  },
  createdBy: {
    select: { id: true, name: true, email: true },
  },
  property: {
    select: { id: true, name: true, address: true },
  },
  unit: {
    select: { id: true, label: true, floor: true },
  },
} as const;

function generateTicketReplyToken(): string {
  return `TKT-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
}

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
  let resolvedPropertyId: string | undefined = input.propertyId;
  let resolvedUnitId: string | undefined = input.unitId;

  if (input.propertyId) {
    const property = await prisma.property.findFirst({
      where: { id: input.propertyId, organizationId },
    });
    if (!property) {
      throw new AppError("Property not found.", 404);
    }
  }

  if (input.unitId) {
    const unit = await prisma.unit.findFirst({
      where: { id: input.unitId, organizationId },
    });
    if (!unit) {
      throw new AppError("Unit not found.", 404);
    }
    if (resolvedPropertyId && unit.propertyId !== resolvedPropertyId) {
      throw new AppError(
        "The selected unit does not belong to the specified property.",
        400,
      );
    }
    resolvedPropertyId = unit.propertyId;
    resolvedUnitId = unit.id;
  }

  return prisma.ticket.create({
    data: {
      organizationId,
      createdById: creatorId,
      propertyId: resolvedPropertyId,
      unitId: resolvedUnitId,
      replyToken: generateTicketReplyToken(),
      title: input.title,
      description: input.description,
      priority: input.priority ?? TicketPriority.MEDIUM,
    },
    include: ticketRelationSelect,
  });
}

export async function getTickets(
  organizationId: string,
  userId: string,
  role: UserRole,
) {
  return prisma.ticket.findMany({
    where: ticketAccessFilter(organizationId, userId, role),
    include: ticketRelationSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

export async function getTicketsPaginated(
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
  const limit = Math.min(Math.max(options?.limit ?? 50, 1), 100);
  const where: Prisma.TicketWhereInput = {
    ...ticketAccessFilter(organizationId, userId, role),
    ...(options?.status ? { status: options.status } : {}),
    ...(options?.priority ? { priority: options.priority } : {}),
    ...(options?.propertyId ? { propertyId: options.propertyId } : {}),
    ...(options?.search
      ? {
          OR: [
            { title: { contains: options.search, mode: "insensitive" } },
            { description: { contains: options.search, mode: "insensitive" } },
            { replyToken: { contains: options.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const rows = await prisma.ticket.findMany({
    where,
    include: ticketRelationSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(options?.cursor
      ? {
          cursor: { id: options.cursor },
          skip: 1,
        }
      : {}),
  });

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? items[items.length - 1]?.id ?? null : null;

  return {
    items,
    pagination: {
      limit,
      hasMore,
      nextCursor,
    },
  };
}

export async function getTicketById(
  organizationId: string,
  ticketId: string,
  userId?: string,
  role?: UserRole,
) {
  const ticket = await prisma.ticket.findFirst({
    where: {
      id: ticketId,
      ...ticketAccessFilter(organizationId, userId, role),
    },
    include: {
      ...ticketRelationSelect,
      events: {
        where: { organizationId },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!ticket) return null;

  const actorIds = [...new Set(ticket.events.map((e) => e.actorId))];
  const actors =
    actorIds.length > 0
      ? await prisma.user.findMany({
          where: { organizationId, id: { in: actorIds } },
          select: { id: true, name: true, role: true },
        })
      : [];
  const actorMap = new Map(actors.map((a) => [a.id, a]));

  return {
    ...ticket,
    events: ticket.events.map((event) => ({
      ...event,
      actor: actorMap.get(event.actorId) ?? null,
    })),
  };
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
      include: ticketRelationSelect,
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
    const technicianUser = await tx.user.findFirst({
      where: {
        id: technicianId,
        organizationId,
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
      include: {
        technicianProfile: {
          include: {
            properties: {
              where: { organizationId },
              select: { propertyId: true },
            },
          },
        },
      },
    });
    if (!technicianUser) {
      throw new Error("Technician not found.");
    }

    const existingTicket = await tx.ticket.findFirst({
      where: {
        id: ticketId,
        organizationId,
      },
      select: {
        id: true,
        propertyId: true,
      },
    });

    if (existingTicket?.propertyId) {
      const coveredPropertyIds =
        technicianUser.technicianProfile?.properties.map((p) => p.propertyId) ??
        [];
      if (!coveredPropertyIds.includes(existingTicket.propertyId)) {
        throw new AppError(
          "Technician does not cover the property associated with this ticket.",
          400,
        );
      }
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
      include: ticketRelationSelect,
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
    await tx.ticketEvent.createMany({
      data: [
        {
          organizationId,
          ticketId: duplicateTicketId,
          actorId,
          eventType: "TICKET_MERGED",
          previousStatus: duplicateTicket.status,
          newStatus: TicketStatus.CLOSED,
          reasonCode: `MERGED_INTO:${originalTicketId}`,
        },
        {
          organizationId,
          ticketId: originalTicketId,
          actorId,
          eventType: "TICKET_MERGED",
          previousStatus: originalTicket.status,
          newStatus: originalTicket.status,
          reasonCode: `MERGED_FROM:${duplicateTicketId}`,
        },
      ],
    });
    return tx.ticket.findFirst({
      where: {
        id: duplicateTicketId,
        organizationId,
      },
      include: ticketRelationSelect,
    });
  });
}
