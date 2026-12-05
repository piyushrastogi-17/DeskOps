import { UserRole } from "@prisma/client";
import { AppError } from "../../utils/app-error";
import * as technicianRepository from "./technician.repository";
import type { CreateSkillInput, CreateTechnicianInput } from "./technician.validation";

export async function createSkill(
  organizationId: string,
  input: CreateSkillInput,
) {
  return technicianRepository.createSkill(organizationId, input);
}

export async function listSkills(organizationId: string) {
  return technicianRepository.listSkills(organizationId);
}

export async function createTechnician(
  organizationId: string,
  input: CreateTechnicianInput,
) {
  return technicianRepository.createTechnician(organizationId, input);
}

export async function listTechnicians(
  organizationId: string,
  filters?: { propertyId?: string; skillId?: string },
) {
  return technicianRepository.listTechnicians(organizationId, filters);
}

export async function getTechnician(
  organizationId: string,
  technicianId: string,
  requestingUserId: string,
  requestingRole: UserRole,
) {
  const technician = await technicianRepository.getTechnicianById(
    organizationId,
    technicianId,
  );
  if (!technician) {
    throw new AppError("Technician not found.", 404);
  }
  if (
    requestingRole === UserRole.TECHNICIAN &&
    technician.userId !== requestingUserId
  ) {
    throw new AppError("Technician not found.", 404);
  }
  return technician;
}

export async function setTechnicianSkills(
  organizationId: string,
  technicianId: string,
  skillIds: string[],
) {
  return technicianRepository.setTechnicianSkills(
    organizationId,
    technicianId,
    skillIds,
  );
}

export async function addTechnicianSkill(
  organizationId: string,
  technicianId: string,
  skillId: string,
) {
  return technicianRepository.addTechnicianSkill(
    organizationId,
    technicianId,
    skillId,
  );
}

export async function removeTechnicianSkill(
  organizationId: string,
  technicianId: string,
  skillId: string,
) {
  return technicianRepository.removeTechnicianSkill(
    organizationId,
    technicianId,
    skillId,
  );
}

export async function setTechnicianProperties(
  organizationId: string,
  technicianId: string,
  propertyIds: string[],
) {
  return technicianRepository.setTechnicianProperties(
    organizationId,
    technicianId,
    propertyIds,
  );
}

export async function addTechnicianProperty(
  organizationId: string,
  technicianId: string,
  propertyId: string,
) {
  return technicianRepository.addTechnicianProperty(
    organizationId,
    technicianId,
    propertyId,
  );
}

export async function removeTechnicianProperty(
  organizationId: string,
  technicianId: string,
  propertyId: string,
) {
  return technicianRepository.removeTechnicianProperty(
    organizationId,
    technicianId,
    propertyId,
  );
}
