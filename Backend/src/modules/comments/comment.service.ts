import { UserRole } from "@prisma/client";
import { CreateCommentInput } from "./comment.validation";
import * as commentRepository from "./comment.repository";
import { emitTicketEvent } from "../../sockets/ticket.socket";
import { recordAuditLog } from "../audit/audit.service";

export const createComment = async (
  organizationId: string,
  ticketId: string,
  authorId: string,
  requestingUserRole: UserRole,
  input: CreateCommentInput,
) => {
  const comment = await commentRepository.createComment(
    organizationId,
    ticketId,
    authorId,
    requestingUserRole,
    input,
  );

  emitTicketEvent({
    organizationId,
    ticketId,
    event: "ticket:comment_added",
    internalOnly: comment.isInternal,
    payload: {
      commentId: comment.id,
      ticketId,
      authorId: comment.authorId,
      isInternal: comment.isInternal,
      content: comment.content,
      createdAt: comment.createdAt,
    },
  });

  await recordAuditLog({
    organizationId,
    actorId: authorId,
    actorRole: requestingUserRole,
    entity: "Comment",
    entityId: comment.id,
    action: comment.isInternal ? "INTERNAL_COMMENT_ADDED" : "PUBLIC_COMMENT_ADDED",
    newValue: {
      ticketId,
      isInternal: comment.isInternal,
    },
  });

  return comment;
};

export const getComments = (
  organizationId: string,
  ticketId: string,
  userId: string,
  requestingUserRole: UserRole,
) => {
  return commentRepository.getComments(
    organizationId,
    ticketId,
    userId,
    requestingUserRole,
  );
};
