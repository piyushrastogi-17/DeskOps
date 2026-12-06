import type { Request, Response, NextFunction } from "express";
import {
  addTechnicianPropertySchema,
  addTechnicianSkillSchema,
  createSkillSchema,
  createTechnicianSchema,
  setTechnicianPropertiesSchema,
  setTechnicianSkillsSchema,
} from "./technician.validation";
import * as technicianService from "./technician.service";
import { recordAuditLog } from "../audit/audit.service";

export async function createSkill(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createSkillSchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const skill = await technicianService.createSkill(organizationId, input);
    return res.status(201).json({ success: true, data: skill });
  } catch (error) {
    return next(error);
  }
}

export async function listSkills(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId } = req.tenant!;
    const skills = await technicianService.listSkills(organizationId);
    return res.status(200).json({ success: true, data: skills });
  } catch (error) {
    return next(error);
  }
}

export async function createTechnician(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createTechnicianSchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const technician = await technicianService.createTechnician(
      organizationId,
      input,
    );
    return res.status(201).json({ success: true, data: technician });
  } catch (error) {
    return next(error);
  }
}

export async function listTechnicians(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId } = req.tenant!;
    const propertyId =
      typeof req.query.propertyId === "string" ? req.query.propertyId : undefined;
    const skillId =
      typeof req.query.skillId === "string" ? req.query.skillId : undefined;
    const technicians = await technicianService.listTechnicians(organizationId, {
      propertyId,
      skillId,
    });
    return res.status(200).json({ success: true, data: technicians });
  } catch (error) {
    return next(error);
  }
}

export async function getTechnician(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId, userId, role } = req.auth!;
    const technician = await technicianService.getTechnician(
      organizationId,
      req.params.technicianId as string,
      userId,
      role,
    );
    return res.status(200).json({ success: true, data: technician });
  } catch (error) {
    return next(error);
  }
}

export async function setTechnicianSkills(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = setTechnicianSkillsSchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const technician = await technicianService.setTechnicianSkills(
      organizationId,
      req.params.technicianId as string,
      input.skillIds,
    );
    await recordAuditLog({
      organizationId,
      actorId: req.auth?.userId,
      actorRole: req.auth?.role,
      entity: "Technician",
      entityId: req.params.technicianId as string,
      action: "TECHNICIAN_SKILLS_UPDATED",
      newValue: { skillIds: input.skillIds },
      requestId: req.requestId,
    });
    return res.status(200).json({ success: true, data: technician });
  } catch (error) {
    return next(error);
  }
}

export async function addTechnicianSkill(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = addTechnicianSkillSchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const technician = await technicianService.addTechnicianSkill(
      organizationId,
      req.params.technicianId as string,
      input.skillId,
    );
    return res.status(200).json({ success: true, data: technician });
  } catch (error) {
    return next(error);
  }
}

export async function removeTechnicianSkill(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId } = req.tenant!;
    const technician = await technicianService.removeTechnicianSkill(
      organizationId,
      req.params.technicianId as string,
      req.params.skillId as string,
    );
    return res.status(200).json({ success: true, data: technician });
  } catch (error) {
    return next(error);
  }
}

export async function setTechnicianProperties(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = setTechnicianPropertiesSchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const technician = await technicianService.setTechnicianProperties(
      organizationId,
      req.params.technicianId as string,
      input.propertyIds,
    );
    await recordAuditLog({
      organizationId,
      actorId: req.auth?.userId,
      actorRole: req.auth?.role,
      entity: "Technician",
      entityId: req.params.technicianId as string,
      action: "TECHNICIAN_PROPERTIES_UPDATED",
      newValue: { propertyIds: input.propertyIds },
      requestId: req.requestId,
    });
    return res.status(200).json({ success: true, data: technician });
  } catch (error) {
    return next(error);
  }
}

export async function addTechnicianProperty(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = addTechnicianPropertySchema.parse(req.body);
    const { organizationId } = req.tenant!;
    const technician = await technicianService.addTechnicianProperty(
      organizationId,
      req.params.technicianId as string,
      input.propertyId,
    );
    return res.status(200).json({ success: true, data: technician });
  } catch (error) {
    return next(error);
  }
}

export async function removeTechnicianProperty(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId } = req.tenant!;
    const technician = await technicianService.removeTechnicianProperty(
      organizationId,
      req.params.technicianId as string,
      req.params.propertyId as string,
    );
    return res.status(200).json({ success: true, data: technician });
  } catch (error) {
    return next(error);
  }
}
