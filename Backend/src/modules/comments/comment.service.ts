import { UserRole } from "@prisma/client";
import { CreateCommentInput } from "./comment.validation";
import * as commentRepository from "./comment.repository";
export const createComment = (
  organizationId: string,
  ticketId: string,
  authorId: string,
  requestingUserRole: UserRole,
  input: CreateCommentInput
) => {
  return commentRepository.createComment(
    organizationId,
    ticketId,
    authorId,
    requestingUserRole,
    input
  );
};
export const getComments = (
  organizationId: string,
  ticketId: string,
  userId: string,
  requestingUserRole: UserRole
) => {
  return commentRepository.getComments(
    organizationId,
    ticketId,
    userId,
    requestingUserRole
  );
};
