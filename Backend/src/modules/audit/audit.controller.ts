import type { Request, Response, NextFunction } from "express";
import * as auditService from "./audit.service";

export async function listAuditLogs(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId } = req.tenant!;
    const entity =
      typeof req.query.entity === "string" && req.query.entity.trim()
        ? req.query.entity.trim()
        : undefined;
    const action =
      typeof req.query.action === "string" && req.query.action.trim()
        ? req.query.action.trim()
        : undefined;
    const cursor =
      typeof req.query.cursor === "string" && req.query.cursor.trim()
        ? req.query.cursor.trim()
        : undefined;
    const rawLimit =
      typeof req.query.limit === "string"
        ? Number.parseInt(req.query.limit, 10)
        : undefined;
    const limit =
      rawLimit && Number.isFinite(rawLimit) && rawLimit > 0
        ? rawLimit
        : undefined;

    const result = await auditService.listAuditLogs(organizationId, {
      entity,
      action,
      limit,
      cursor,
    });

    return res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination,
    });
  } catch (error) {
    return next(error);
  }
}
