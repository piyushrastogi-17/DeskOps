import { Prisma } from "@prisma/client";
import prisma from "../../config/database";
import { AppError } from "../../utils/app-error";
import type { CreatePropertyInput, UpdatePropertyInput } from "./property.validation";

export async function createProperty(
  organizationId: string,
  input: CreatePropertyInput,
) {
  try {
    return await prisma.property.create({
      data: {
        organizationId,
        name: input.name,
        address: input.address,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError("A property with this name already exists in your organization.", 409);
    }
    throw error;
  }
}

export async function listProperties(organizationId: string) {
  return prisma.property.findMany({
    where: { organizationId },
    include: {
      _count: {
        select: {
          units: true,
          technicianProperties: true,
          tickets: true,
        },
      },
    },
    orderBy: { name: "asc" },
  });
}

export async function getPropertyById(
  organizationId: string,
  propertyId: string,
) {
  return prisma.property.findFirst({
    where: {
      id: propertyId,
      organizationId,
    },
    include: {
      units: {
        where: { organizationId },
        orderBy: [{ floor: "asc" }, { label: "asc" }],
      },
      technicianProperties: {
        where: { organizationId },
        include: {
          technician: {
            include: {
              user: {
                select: { id: true, name: true, email: true, isActive: true },
              },
            },
          },
        },
      },
    },
  });
}

export async function updateProperty(
  organizationId: string,
  propertyId: string,
  input: UpdatePropertyInput,
) {
  try {
    const result = await prisma.property.updateMany({
      where: {
        id: propertyId,
        organizationId,
      },
      data: input,
    });

    if (result.count === 0) {
      return null;
    }

    return getPropertyById(organizationId, propertyId);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError("A property with this name already exists in your organization.", 409);
    }
    throw error;
  }
}
