import bcrypt from "bcryptjs";
import { Prisma, UserRole } from "@prisma/client";
import prisma from "../../config/database";
import { AppError } from "../../utils/app-error";
import type { CreateUserInput } from "./user.validation";

export async function createUser(
  organizationId: string,
  input: CreateUserInput,
) {
  const passwordHash = await bcrypt.hash(input.password, 12);

  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          organizationId,
          name: input.name,
          email: input.email,
          passwordHash,
          role: input.role,
        },
        select: {
          id: true,
          organizationId: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      });

      if (input.role === UserRole.TECHNICIAN) {
        await tx.technician.create({
          data: {
            organizationId,
            userId: user.id,
          },
        });
      }

      return user;
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError("A user with this email already exists in your organization.", 409);
    }
    throw error;
  }
}

export async function listUsers(organizationId: string, role?: UserRole) {
  return prisma.user.findMany({
    where: {
      organizationId,
      ...(role ? { role } : {}),
    },
    select: {
      id: true,
      organizationId: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      technicianProfile: {
        select: {
          id: true,
          skills: { select: { skill: { select: { id: true, name: true } } } },
          properties: { select: { property: { select: { id: true, name: true } } } },
        },
      },
    },
    orderBy: { name: "asc" },
  });
}
