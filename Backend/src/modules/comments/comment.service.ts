
import { CreateCommentInput } from "./comment.validation";
import * as commentRepository from "./comment.repository";

export const createComment = (
  organizationId: string,
  ticketId: string,
  authorId: string,
  requestingUserRole: string,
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
  requestingUserRole: string
) => {
  return commentRepository.getComments(
    organizationId,
    ticketId,
    requestingUserRole
  );
};
