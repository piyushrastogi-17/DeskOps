import type { Request, Response, NextFunction } from "express";
import { UserRole } from "@prisma/client";
import { createUserSchema } from "./user.validation";
import * as userService from "./user.service";

export async function createUser(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createUserSchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const user = await userService.createUser(organizationId, input);
    return res.status(201).json({ success: true, data: user });
  } catch (error) {
    return next(error);
  }
}

export async function listUsers(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId } = req.tenant!;
    const roleParam =
      typeof req.query.role === "string" &&
      Object.values(UserRole).includes(req.query.role as UserRole)
        ? (req.query.role as UserRole)
        : undefined;
    const users = await userService.listUsers(organizationId, roleParam);
    return res.status(200).json({ success: true, data: users });
  } catch (error) {
    return next(error);
  }
}
