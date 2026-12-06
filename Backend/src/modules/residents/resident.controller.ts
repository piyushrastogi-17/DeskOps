import type { Request, Response, NextFunction } from "express";
import {
  createResidentSchema,
  updateResidentSchema,
} from "./resident.validation";
import * as residentService from "./resident.service";
import { recordAuditLog } from "../audit/audit.service";

export async function createResident(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createResidentSchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const resident = await residentService.createResident(organizationId, input);
    await recordAuditLog({
      organizationId,
      actorId: req.auth?.userId,
      actorRole: req.auth?.role,
      entity: "Resident",
      entityId: resident.id,
      action: "RESIDENT_CREATED",
      newValue: { unitId: resident.unitId, email: resident.email, name: resident.name },
      requestId: req.requestId,
    });
    return res.status(201).json({ success: true, data: resident });
  } catch (error) {
    return next(error);
  }
}

export async function listResidents(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId, userId, role } = req.auth!;
    const unitId =
      typeof req.query.unitId === "string" ? req.query.unitId : undefined;
    const propertyId =
      typeof req.query.propertyId === "string" ? req.query.propertyId : undefined;
    const residents = await residentService.listResidents(
      organizationId,
      userId,
      role,
      { unitId, propertyId },
    );
    return res.status(200).json({ success: true, data: residents });
  } catch (error) {
    return next(error);
  }
}

export async function getResident(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId, userId, role } = req.auth!;
    const resident = await residentService.getResident(
      organizationId,
      req.params.residentId as string,
      userId,
      role,
    );
    return res.status(200).json({ success: true, data: resident });
  } catch (error) {
    return next(error);
  }
}

export async function updateResident(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = updateResidentSchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const resident = await residentService.updateResident(
      organizationId,
      req.params.residentId as string,
      input,
    );
    await recordAuditLog({
      organizationId,
      actorId: req.auth?.userId,
      actorRole: req.auth?.role,
      entity: "Resident",
      entityId: resident.id,
      action: "RESIDENT_UPDATED",
      newValue: input,
      requestId: req.requestId,
    });
    return res.status(200).json({ success: true, data: resident });
  } catch (error) {
    return next(error);
  }
}
