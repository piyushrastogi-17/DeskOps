import type { Request, Response, NextFunction } from "express";
import {
  createResidentSchema,
  updateResidentSchema,
} from "./resident.validation";
import * as residentService from "./resident.service";

export async function createResident(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createResidentSchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const resident = await residentService.createResident(organizationId, input);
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
    return res.status(200).json({ success: true, data: resident });
  } catch (error) {
    return next(error);
  }
}
