import { AppError } from "../../utils/app-error";
import * as unitRepository from "./unit.repository";
import type { CreateUnitInput, UpdateUnitInput } from "./unit.validation";

export async function createUnit(
  organizationId: string,
  input: CreateUnitInput,
) {
  return unitRepository.createUnit(organizationId, input);
}

export async function listUnits(organizationId: string, propertyId?: string) {
  return unitRepository.listUnits(organizationId, propertyId);
}

export async function getUnit(organizationId: string, unitId: string) {
  const unit = await unitRepository.getUnitById(organizationId, unitId);
  if (!unit) {
    throw new AppError("Unit not found.", 404);
  }
  return unit;
}

export async function updateUnit(
  organizationId: string,
  unitId: string,
  input: UpdateUnitInput,
) {
  const unit = await unitRepository.updateUnit(organizationId, unitId, input);
  if (!unit) {
    throw new AppError("Unit not found.", 404);
  }
  return unit;
}
