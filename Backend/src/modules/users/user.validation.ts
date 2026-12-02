import { z } from "zod";
import { UserRole } from "@prisma/client";

// Only the technician list is open to staff (design doc 4.6).
export const listUsersSchema = z.object({
  role: z.literal(UserRole.TECHNICIAN),
});
