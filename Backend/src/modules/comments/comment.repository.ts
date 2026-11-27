
import prisma from "../../config/database";
import { CreateCommentInput } from "./comment.validation";

export const createComment = async (
  organizationId: string,
  ticketId: string,
  authorId: string,
  requestingUserRole: string,
  input: CreateCommentInput
) => {
  const isStaff =
    requestingUserRole === "ORGANIZATION_ADMIN" ||
    requestingUserRole === "SERVICE_DESK" ||
    requestingUserRole === "TECHNICIAN";

  if (input.isInternal && !isStaff) {
    throw new Error("You are not authorized to create internal comments");
  }

  const ticket = await prisma.ticket.findFirst({
    where: {
      id: ticketId,
      organizationId,
      mergedIntoId: null,
    },
  });

  if (!ticket) {
    throw new Error("Ticket not found");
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
  requestingUserRole: string
) => {
  const ticket = await prisma.ticket.findFirst({
    where: {
      id: ticketId,
      organizationId,
    },
  });

  if (!ticket) {
    throw new Error("Ticket not found");
  }

  const isStaff =
    requestingUserRole === "ORGANIZATION_ADMIN" ||
    requestingUserRole === "SERVICE_DESK" ||
    requestingUserRole === "TECHNICIAN";

  return prisma.comment.findMany({
    where: {
      organizationId,
      ticketId,
      ...(isStaff ? {} : { isInternal: false }),
    },
    orderBy: {
      createdAt: "asc",
    },
  });
};
