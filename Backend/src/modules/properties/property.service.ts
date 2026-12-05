import { AppError } from "../../utils/app-error";
import * as propertyRepository from "./property.repository";
import type { CreatePropertyInput, UpdatePropertyInput } from "./property.validation";

export async function createProperty(
  organizationId: string,
  input: CreatePropertyInput,
) {
  return propertyRepository.createProperty(organizationId, input);
}

export async function listProperties(organizationId: string) {
  return propertyRepository.listProperties(organizationId);
}

export async function getProperty(organizationId: string, propertyId: string) {
  const property = await propertyRepository.getPropertyById(
    organizationId,
    propertyId,
  );
  if (!property) {
    throw new AppError("Property not found.", 404);
  }
  return property;
}

export async function updateProperty(
  organizationId: string,
  propertyId: string,
  input: UpdatePropertyInput,
) {
  const updated = await propertyRepository.updateProperty(
    organizationId,
    propertyId,
    input,
  );
  if (!updated) {
    throw new AppError("Property not found.", 404);
  }
  return updated;
}
