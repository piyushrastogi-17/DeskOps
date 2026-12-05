import { Prisma, UserRole } from "@prisma/client";
import prisma from "../../config/database";
import { AppError } from "../../utils/app-error";
import type {
  CreateResidentInput,
  UpdateResidentInput,
} from "./resident.validation";

export async function createResident(
  organizationId: string,
  input: CreateResidentInput,
) {
  const unit = await prisma.unit.findFirst({
    where: {
      id: input.unitId,
      organizationId,
    },
  });

  if (!unit) {
    throw new AppError("Unit not found.", 404);
  }

  if (input.userId) {
    const user = await prisma.user.findFirst({
      where: {
        id: input.userId,
        organizationId,
      },
    });
    if (!user) {
      throw new AppError("User not found.", 404);
    }
    if (user.role !== UserRole.RESIDENT) {
      throw new AppError("Associated user must have the RESIDENT role.", 400);
    }
  }

  try {
    return await prisma.resident.create({
      data: {
        organizationId,
        unitId: unit.id,
        userId: input.userId,
        name: input.name,
        email: input.email,
        phone: input.phone,
        stayStart: input.stayStart ? new Date(input.stayStart) : undefined,
        stayEnd: input.stayEnd ? new Date(input.stayEnd) : undefined,
      },
      include: {
        unit: {
          include: {
            property: { select: { id: true, name: true } },
          },
        },
        user: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError(
        "This resident email is already associated with the selected unit.",
        409,
      );
    }
    throw error;
  }
}

export async function listResidents(
  organizationId: string,
  userId: string,
  role: UserRole,
  filters?: { unitId?: string; propertyId?: string },
) {
  return prisma.resident.findMany({
    where: {
      organizationId,
      ...(role === UserRole.RESIDENT ? { userId } : {}),
      ...(filters?.unitId ? { unitId: filters.unitId } : {}),
      ...(filters?.propertyId ? { unit: { propertyId: filters.propertyId } } : {}),
    },
    include: {
      unit: {
        include: {
          property: { select: { id: true, name: true } },
        },
      },
      user: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
    orderBy: { name: "asc" },
  });
}

export async function getResidentById(
  organizationId: string,
  residentId: string,
  userId: string,
  role: UserRole,
) {
  return prisma.resident.findFirst({
    where: {
      id: residentId,
      organizationId,
      ...(role === UserRole.RESIDENT ? { userId } : {}),
    },
    include: {
      unit: {
        include: {
          property: { select: { id: true, name: true, address: true } },
        },
      },
      user: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
  });
}

export async function updateResident(
  organizationId: string,
  residentId: string,
  input: UpdateResidentInput,
) {
  if (input.unitId) {
    const unit = await prisma.unit.findFirst({
      where: {
        id: input.unitId,
        organizationId,
      },
    });
    if (!unit) {
      throw new AppError("Unit not found.", 404);
    }
  }

  if (input.userId) {
    const user = await prisma.user.findFirst({
      where: {
        id: input.userId,
        organizationId,
      },
    });
    if (!user) {
      throw new AppError("User not found.", 404);
    }
    if (user.role !== UserRole.RESIDENT) {
      throw new AppError("Associated user must have the RESIDENT role.", 400);
    }
  }

  const data: Prisma.ResidentUpdateManyMutationInput = {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.phone !== undefined ? { phone: input.phone } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    ...(input.stayStart !== undefined
      ? { stayStart: input.stayStart ? new Date(input.stayStart) : null }
      : {}),
    ...(input.stayEnd !== undefined
      ? { stayEnd: input.stayEnd ? new Date(input.stayEnd) : null }
      : {}),
  };

  const result = await prisma.resident.updateMany({
    where: {
      id: residentId,
      organizationId,
    },
    data: {
      ...data,
      ...(input.unitId !== undefined ? { unitId: input.unitId } : {}),
      ...(input.userId !== undefined ? { userId: input.userId } : {}),
    },
  });

  if (result.count === 0) {
    return null;
  }

  return prisma.resident.findFirst({
    where: { id: residentId, organizationId },
    include: {
      unit: {
        include: { property: { select: { id: true, name: true } } },
      },
      user: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
  });
}
