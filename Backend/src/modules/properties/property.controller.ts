import type { Request, Response, NextFunction } from "express";
import { createPropertySchema, updatePropertySchema } from "./property.validation";
import * as propertyService from "./property.service";
import { createUnitForPropertySchema } from "../units/unit.validation";
import * as unitService from "../units/unit.service";
import { recordAuditLog } from "../audit/audit.service";

export async function createProperty(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createPropertySchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const property = await propertyService.createProperty(organizationId, input);
    await recordAuditLog({
      organizationId,
      actorId: req.auth?.userId,
      actorRole: req.auth?.role,
      entity: "Property",
      entityId: property.id,
      action: "PROPERTY_CREATED",
      newValue: { name: property.name, address: property.address },
      requestId: req.requestId,
    });
    return res.status(201).json({ success: true, data: property });
  } catch (error) {
    return next(error);
  }
}

export async function listProperties(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId } = req.tenant!;
    const properties = await propertyService.listProperties(organizationId);
    return res.status(200).json({ success: true, data: properties });
  } catch (error) {
    return next(error);
  }
}

export async function getProperty(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId } = req.tenant!;
    const property = await propertyService.getProperty(
      organizationId,
      req.params.propertyId as string,
    );
    return res.status(200).json({ success: true, data: property });
  } catch (error) {
    return next(error);
  }
}

export async function updateProperty(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = updatePropertySchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const property = await propertyService.updateProperty(
      organizationId,
      req.params.propertyId as string,
      input,
    );
    await recordAuditLog({
      organizationId,
      actorId: req.auth?.userId,
      actorRole: req.auth?.role,
      entity: "Property",
      entityId: property.id,
      action: "PROPERTY_UPDATED",
      newValue: input,
      requestId: req.requestId,
    });
    return res.status(200).json({ success: true, data: property });
  } catch (error) {
    return next(error);
  }
}

export async function createPropertyUnit(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createUnitForPropertySchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const unit = await unitService.createUnit(organizationId, {
      propertyId: req.params.propertyId as string,
      label: input.label,
      floor: input.floor,
    });
    return res.status(201).json({ success: true, data: unit });
  } catch (error) {
    return next(error);
  }
}

export async function listPropertyUnits(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId } = req.tenant!;
    const propertyId = req.params.propertyId as string;
    await propertyService.getProperty(organizationId, propertyId);
    const units = await unitService.listUnits(organizationId, propertyId);
    return res.status(200).json({ success: true, data: units });
  } catch (error) {
    return next(error);
  }
}
