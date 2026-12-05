import { UserRole } from "@prisma/client";
import { AppError } from "../../utils/app-error";
import * as residentRepository from "./resident.repository";
import type {
  CreateResidentInput,
  UpdateResidentInput,
} from "./resident.validation";

export async function createResident(
  organizationId: string,
  input: CreateResidentInput,
) {
  return residentRepository.createResident(organizationId, input);
}

export async function listResidents(
  organizationId: string,
  userId: string,
  role: UserRole,
  filters?: { unitId?: string; propertyId?: string },
) {
  return residentRepository.listResidents(organizationId, userId, role, filters);
}

export async function getResident(
  organizationId: string,
  residentId: string,
  userId: string,
  role: UserRole,
) {
  const resident = await residentRepository.getResidentById(
    organizationId,
    residentId,
    userId,
    role,
  );
  if (!resident) {
    throw new AppError("Resident not found.", 404);
  }
  return resident;
}

export async function updateResident(
  organizationId: string,
  residentId: string,
  input: UpdateResidentInput,
) {
  const resident = await residentRepository.updateResident(
    organizationId,
    residentId,
    input,
  );
  if (!resident) {
    throw new AppError("Resident not found.", 404);
  }
  return resident;
}
