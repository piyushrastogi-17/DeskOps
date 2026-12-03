import type { UserRole } from "@prisma/client";
import prisma from "../../config/database";

/** Active users with a role. Names only: callers do not need contact details. */
export async function getActiveUsersByRole(
  organizationId: string,
  role: UserRole,
) {
  return prisma.user.findMany({
    where: { organizationId, role, isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}
