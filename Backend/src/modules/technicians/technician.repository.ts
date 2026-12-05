import { Prisma, UserRole } from "@prisma/client";
import prisma from "../../config/database";
import { AppError } from "../../utils/app-error";
import type { CreateSkillInput, CreateTechnicianInput } from "./technician.validation";

const technicianInclude = {
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
    },
  },
  skills: {
    include: {
      skill: { select: { id: true, name: true } },
    },
  },
  properties: {
    include: {
      property: { select: { id: true, name: true, address: true } },
    },
  },
} as const;

export async function createSkill(
  organizationId: string,
  input: CreateSkillInput,
) {
  try {
    return await prisma.skill.create({
      data: {
        organizationId,
        name: input.name,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError("A skill with this name already exists.", 409);
    }
    throw error;
  }
}

export async function listSkills(organizationId: string) {
  return prisma.skill.findMany({
    where: { organizationId },
    orderBy: { name: "asc" },
  });
}

export async function createTechnician(
  organizationId: string,
  input: CreateTechnicianInput,
) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findFirst({
      where: {
        id: input.userId,
        organizationId,
      },
    });

    if (!user) {
      throw new AppError("User not found.", 404);
    }

    if (user.role !== UserRole.TECHNICIAN) {
      throw new AppError("User must have the TECHNICIAN role.", 400);
    }

    const existing = await tx.technician.findFirst({
      where: { userId: user.id, organizationId },
    });
    if (existing) {
      throw new AppError("Technician profile already exists for this user.", 409);
    }

    if (input.skillIds && input.skillIds.length > 0) {
      const uniqueSkillIds = [...new Set(input.skillIds)];
      const skillsCount = await tx.skill.count({
        where: { id: { in: uniqueSkillIds }, organizationId },
      });
      if (skillsCount !== uniqueSkillIds.length) {
        throw new AppError("One or more skills were not found in this organization.", 404);
      }
    }

    if (input.propertyIds && input.propertyIds.length > 0) {
      const uniquePropertyIds = [...new Set(input.propertyIds)];
      const propertiesCount = await tx.property.count({
        where: { id: { in: uniquePropertyIds }, organizationId },
      });
      if (propertiesCount !== uniquePropertyIds.length) {
        throw new AppError("One or more properties were not found in this organization.", 404);
      }
    }

    const technician = await tx.technician.create({
      data: {
        organizationId,
        userId: user.id,
      },
    });

    if (input.skillIds && input.skillIds.length > 0) {
      await tx.technicianSkill.createMany({
        data: [...new Set(input.skillIds)].map((skillId) => ({
          organizationId,
          technicianId: technician.id,
          skillId,
        })),
        skipDuplicates: true,
      });
    }

    if (input.propertyIds && input.propertyIds.length > 0) {
      await tx.technicianProperty.createMany({
        data: [...new Set(input.propertyIds)].map((propertyId) => ({
          organizationId,
          technicianId: technician.id,
          propertyId,
        })),
        skipDuplicates: true,
      });
    }

    return tx.technician.findFirstOrThrow({
      where: { id: technician.id, organizationId },
      include: technicianInclude,
    });
  });
}

export async function listTechnicians(
  organizationId: string,
  filters?: { propertyId?: string; skillId?: string },
) {
  return prisma.technician.findMany({
    where: {
      organizationId,
      ...(filters?.propertyId
        ? {
            properties: {
              some: {
                organizationId,
                propertyId: filters.propertyId,
              },
            },
          }
        : {}),
      ...(filters?.skillId
        ? {
            skills: {
              some: {
                organizationId,
                skillId: filters.skillId,
              },
            },
          }
        : {}),
    },
    include: technicianInclude,
    orderBy: { createdAt: "asc" },
  });
}

export async function getTechnicianById(
  organizationId: string,
  technicianId: string,
) {
  return prisma.technician.findFirst({
    where: {
      id: technicianId,
      organizationId,
    },
    include: technicianInclude,
  });
}

export async function setTechnicianSkills(
  organizationId: string,
  technicianId: string,
  skillIds: string[],
) {
  return prisma.$transaction(async (tx) => {
    const technician = await tx.technician.findFirst({
      where: { id: technicianId, organizationId },
    });
    if (!technician) {
      throw new AppError("Technician not found.", 404);
    }

    const uniqueSkillIds = [...new Set(skillIds)];
    if (uniqueSkillIds.length > 0) {
      const foundCount = await tx.skill.count({
        where: { id: { in: uniqueSkillIds }, organizationId },
      });
      if (foundCount !== uniqueSkillIds.length) {
        throw new AppError("One or more skills were not found in this organization.", 404);
      }
    }

    await tx.technicianSkill.deleteMany({
      where: { technicianId, organizationId },
    });

    if (uniqueSkillIds.length > 0) {
      await tx.technicianSkill.createMany({
        data: uniqueSkillIds.map((skillId) => ({
          organizationId,
          technicianId,
          skillId,
        })),
        skipDuplicates: true,
      });
    }

    return tx.technician.findFirstOrThrow({
      where: { id: technicianId, organizationId },
      include: technicianInclude,
    });
  });
}

export async function addTechnicianSkill(
  organizationId: string,
  technicianId: string,
  skillId: string,
) {
  const [technician, skill] = await Promise.all([
    prisma.technician.findFirst({ where: { id: technicianId, organizationId } }),
    prisma.skill.findFirst({ where: { id: skillId, organizationId } }),
  ]);

  if (!technician) {
    throw new AppError("Technician not found.", 404);
  }
  if (!skill) {
    throw new AppError("Skill not found.", 404);
  }

  await prisma.technicianSkill.upsert({
    where: {
      organizationId_technicianId_skillId: {
        organizationId,
        technicianId,
        skillId,
      },
    },
    create: {
      organizationId,
      technicianId,
      skillId,
    },
    update: {},
  });

  return getTechnicianById(organizationId, technicianId);
}

export async function removeTechnicianSkill(
  organizationId: string,
  technicianId: string,
  skillId: string,
) {
  const technician = await prisma.technician.findFirst({
    where: { id: technicianId, organizationId },
  });
  if (!technician) {
    throw new AppError("Technician not found.", 404);
  }

  await prisma.technicianSkill.deleteMany({
    where: { organizationId, technicianId, skillId },
  });

  return getTechnicianById(organizationId, technicianId);
}

export async function setTechnicianProperties(
  organizationId: string,
  technicianId: string,
  propertyIds: string[],
) {
  return prisma.$transaction(async (tx) => {
    const technician = await tx.technician.findFirst({
      where: { id: technicianId, organizationId },
    });
    if (!technician) {
      throw new AppError("Technician not found.", 404);
    }

    const uniquePropertyIds = [...new Set(propertyIds)];
    if (uniquePropertyIds.length > 0) {
      const foundCount = await tx.property.count({
        where: { id: { in: uniquePropertyIds }, organizationId },
      });
      if (foundCount !== uniquePropertyIds.length) {
        throw new AppError(
          "One or more properties were not found in this organization.",
          404,
        );
      }
    }

    await tx.technicianProperty.deleteMany({
      where: { technicianId, organizationId },
    });

    if (uniquePropertyIds.length > 0) {
      await tx.technicianProperty.createMany({
        data: uniquePropertyIds.map((propertyId) => ({
          organizationId,
          technicianId,
          propertyId,
        })),
        skipDuplicates: true,
      });
    }

    return tx.technician.findFirstOrThrow({
      where: { id: technicianId, organizationId },
      include: technicianInclude,
    });
  });
}

export async function addTechnicianProperty(
  organizationId: string,
  technicianId: string,
  propertyId: string,
) {
  const [technician, property] = await Promise.all([
    prisma.technician.findFirst({ where: { id: technicianId, organizationId } }),
    prisma.property.findFirst({ where: { id: propertyId, organizationId } }),
  ]);

  if (!technician) {
    throw new AppError("Technician not found.", 404);
  }
  if (!property) {
    throw new AppError("Property not found.", 404);
  }

  await prisma.technicianProperty.upsert({
    where: {
      organizationId_technicianId_propertyId: {
        organizationId,
        technicianId,
        propertyId,
      },
    },
    create: {
      organizationId,
      technicianId,
      propertyId,
    },
    update: {},
  });

  return getTechnicianById(organizationId, technicianId);
}

export async function removeTechnicianProperty(
  organizationId: string,
  technicianId: string,
  propertyId: string,
) {
  const technician = await prisma.technician.findFirst({
    where: { id: technicianId, organizationId },
  });
  if (!technician) {
    throw new AppError("Technician not found.", 404);
  }

  await prisma.technicianProperty.deleteMany({
    where: { organizationId, technicianId, propertyId },
  });

  return getTechnicianById(organizationId, technicianId);
}
