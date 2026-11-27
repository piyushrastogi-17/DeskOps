
import { Request, Response, NextFunction } from "express";
import * as commentService from "./comment.service";
import { createCommentSchema } from "./comment.validation";

export const createComment = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { organizationId, userId, role } = req.auth!;
    const ticketId = req.params.ticketId;

    const input = createCommentSchema.parse(req.body);

    const comment = await commentService.createComment(
      organizationId,
      ticketId as string,
      userId,
      role,
      input
    );

    res.status(201).json({
      success: true,
      data: comment,
    });
  } catch (error) {
    next(error);
  }
};

export const getComments = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { organizationId, role } = req.auth!;
    const ticketId = req.params.ticketId;

    const comments = await commentService.getComments(
      organizationId,
      ticketId as string,
      role
    );

    res.status(200).json({
      success: true,
      data: comments,
    });
  } catch (error) {
    next(error);
  }
};
