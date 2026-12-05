import { UserRole } from "@prisma/client";
import prisma from "../../config/database";
import { CreateCommentInput } from "./comment.validation";
import { AppError } from "../../utils/app-error";

const isStaffRole = (role: UserRole) =>
  role === UserRole.ORGANIZATION_ADMIN ||
  role === UserRole.SERVICE_DESK ||
  role === UserRole.TECHNICIAN;

const ticketAccessFilter = (userId: string, role: UserRole) => {
  if (role === UserRole.TECHNICIAN) {
    return { assignedToId: userId };
  }
  if (role === UserRole.RESIDENT) {
    return { createdById: userId };
  }
  return {};
};

export const createComment = async (
  organizationId: string,
  ticketId: string,
  authorId: string,
  requestingUserRole: UserRole,
  input: CreateCommentInput,
) => {
  const isStaff = isStaffRole(requestingUserRole);

  if (input.isInternal && !isStaff) {
    throw new AppError(
      "You are not authorized to create internal comments",
      403,
    );
  }

  const ticket = await prisma.ticket.findFirst({
    where: {
      id: ticketId,
      organizationId,
      mergedIntoId: null,
      ...ticketAccessFilter(authorId, requestingUserRole),
    },
  });

  if (!ticket) {
    throw new AppError("Ticket not found", 404);
  }

  return prisma.comment.create({
    data: {
      organizationId,
      ticketId,
      authorId,
      content: input.content,
      isInternal: input.isInternal,
    },
  });
};

export const getComments = async (
  organizationId: string,
  ticketId: string,
  userId: string,
  requestingUserRole: UserRole,
) => {
  const isStaff = isStaffRole(requestingUserRole);

  const ticket = await prisma.ticket.findFirst({
    where: {
      id: ticketId,
      organizationId,
      ...ticketAccessFilter(userId, requestingUserRole),
    },
  });

  if (!ticket) {
    throw new AppError("Ticket not found", 404);
  }

  const comments = await prisma.comment.findMany({
    where: {
      organizationId,
      ticketId,
      ...(isStaff ? {} : { isInternal: false }),
    },
    orderBy: {
      createdAt: "asc",
    },
  });

  const authorIds = [...new Set(comments.map((c) => c.authorId))];
  const authors =
    authorIds.length > 0
      ? await prisma.user.findMany({
          where: { organizationId, id: { in: authorIds } },
          select: { id: true, name: true, role: true },
        })
      : [];
  const authorMap = new Map(authors.map((a) => [a.id, a]));

  return comments.map((comment) => ({
    ...comment,
    author: authorMap.get(comment.authorId) ?? null,
  }));
};
