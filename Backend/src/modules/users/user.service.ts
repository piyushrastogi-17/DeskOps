import type { UserRole } from "@prisma/client";
import * as userRepository from "./user.repository";

export async function listUsersByRole(organizationId: string, role: UserRole) {
  return userRepository.getActiveUsersByRole(organizationId, role);
}
