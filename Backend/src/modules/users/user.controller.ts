import type { NextFunction, Request, Response } from "express";
import * as userService from "./user.service";
import { listUsersSchema } from "./user.validation";

export async function listUsers(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { role } = listUsersSchema.parse(req.query);
    const users = await userService.listUsersByRole(
      req.tenant!.organizationId,
      role,
    );

    return res.status(200).json({
      success: true,
      data: users,
    });
  } catch (error) {
    return next(error);
  }
}
