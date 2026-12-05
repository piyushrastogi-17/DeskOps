import { AttachmentStatus, Prisma, UserRole } from "@prisma/client";
import prisma from "../../config/database";

function ticketScope(
  organizationId: string,
  userId: string,
  role: UserRole,
): Prisma.TicketWhereInput {
  const where: Prisma.TicketWhereInput = { organizationId };
  if (role === UserRole.TECHNICIAN) {
    where.assignedToId = userId;
  } else if (role === UserRole.RESIDENT) {
    where.createdById = userId;
  }
  return where;
}

export async function findAccessibleTicket(
  organizationId: string,
  ticketId: string,
  userId: string,
  role: UserRole,
) {
  return prisma.ticket.findFirst({
    where: {
      id: ticketId,
      ...ticketScope(organizationId, userId, role),
    },
    select: {
      id: true,
      organizationId: true,
      mergedIntoId: true,
    },
  });
}

export async function createAttachmentRecord(data: {
  id: string;
  organizationId: string;
  ticketId: string;
  uploadedById: string;
  originalFileName: string;
  storageKey: string;
  contentType: string;
  sizeBytes: number;
}) {
  return prisma.attachment.create({
    data: {
      ...data,
      status: AttachmentStatus.PENDING,
    },
  });
}

export async function findAttachmentById(
  organizationId: string,
  ticketId: string,
  attachmentId: string,
) {
  return prisma.attachment.findFirst({
    where: {
      id: attachmentId,
      ticketId,
      organizationId,
    },
  });
}

export async function listTicketAttachments(
  organizationId: string,
  ticketId: string,
) {
  return prisma.attachment.findMany({
    where: {
      organizationId,
      ticketId,
    },
    include: {
      uploadedBy: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function updateAttachmentMetadata(
  organizationId: string,
  attachmentId: string,
  data: {
    contentType?: string;
    sizeBytes?: number;
    status?: AttachmentStatus;
    thumbnailKey?: string | null;
    failureReason?: string | null;
  },
) {
  await prisma.attachment.updateMany({
    where: {
      id: attachmentId,
      organizationId,
    },
    data,
  });

  return prisma.attachment.findFirst({
    where: {
      id: attachmentId,
      organizationId,
    },
    include: {
      uploadedBy: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
  });
}

export async function deleteAttachmentRecord(
  organizationId: string,
  ticketId: string,
  attachmentId: string,
) {
  const result = await prisma.attachment.deleteMany({
    where: {
      id: attachmentId,
      ticketId,
      organizationId,
    },
  });
  return result.count === 1;
}
