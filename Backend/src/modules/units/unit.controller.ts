import type { Request, Response, NextFunction } from "express";
import { createUnitSchema, updateUnitSchema } from "./unit.validation";
import * as unitService from "./unit.service";

export async function createUnit(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createUnitSchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const unit = await unitService.createUnit(organizationId, input);
    return res.status(201).json({ success: true, data: unit });
  } catch (error) {
    return next(error);
  }
}

export async function listUnits(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId } = req.tenant!;
    const propertyId =
      typeof req.query.propertyId === "string" ? req.query.propertyId : undefined;
    const units = await unitService.listUnits(organizationId, propertyId);
    return res.status(200).json({ success: true, data: units });
  } catch (error) {
    return next(error);
  }
}

export async function getUnit(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId } = req.tenant!;
    const unit = await unitService.getUnit(
      organizationId,
      req.params.unitId as string,
    );
    return res.status(200).json({ success: true, data: unit });
  } catch (error) {
    return next(error);
  }
}

export async function updateUnit(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = updateUnitSchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const unit = await unitService.updateUnit(
      organizationId,
      req.params.unitId as string,
      input,
    );
    return res.status(200).json({ success: true, data: unit });
  } catch (error) {
    return next(error);
  }
}
