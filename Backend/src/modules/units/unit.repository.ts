import { Prisma } from "@prisma/client";
import prisma from "../../config/database";
import { AppError } from "../../utils/app-error";
import type { CreateUnitInput, UpdateUnitInput } from "./unit.validation";

export async function createUnit(
  organizationId: string,
  input: CreateUnitInput,
) {
  const property = await prisma.property.findFirst({
    where: {
      id: input.propertyId,
      organizationId,
    },
  });

  if (!property) {
    throw new AppError("Property not found.", 404);
  }

  try {
    return await prisma.unit.create({
      data: {
        organizationId,
        propertyId: property.id,
        label: input.label,
        floor: input.floor,
      },
      include: {
        property: {
          select: { id: true, name: true },
        },
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError(
        "A unit with this label already exists in this property.",
        409,
      );
    }
    throw error;
  }
}

export async function listUnits(organizationId: string, propertyId?: string) {
  return prisma.unit.findMany({
    where: {
      organizationId,
      ...(propertyId ? { propertyId } : {}),
    },
    include: {
      property: {
        select: { id: true, name: true, address: true },
      },
      _count: {
        select: { residents: true, tickets: true },
      },
    },
    orderBy: [{ propertyId: "asc" }, { floor: "asc" }, { label: "asc" }],
  });
}

export async function getUnitById(organizationId: string, unitId: string) {
  return prisma.unit.findFirst({
    where: {
      id: unitId,
      organizationId,
    },
    include: {
      property: {
        select: { id: true, name: true, address: true },
      },
      residents: {
        where: { organizationId },
        orderBy: { name: "asc" },
      },
    },
  });
}

export async function updateUnit(
  organizationId: string,
  unitId: string,
  input: UpdateUnitInput,
) {
  try {
    const result = await prisma.unit.updateMany({
      where: {
        id: unitId,
        organizationId,
      },
      data: input,
    });

    if (result.count === 0) {
      return null;
    }

    return getUnitById(organizationId, unitId);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError(
        "A unit with this label already exists in this property.",
        409,
      );
    }
    throw error;
  }
}
