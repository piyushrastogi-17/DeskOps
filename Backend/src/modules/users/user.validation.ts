import { z } from "zod";
import { UserRole } from "@prisma/client";

export const createUserSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: z
      .string()
      .trim()
      .email()
      .transform((v) => v.toLowerCase()),
    password: z.string().min(8).max(72),
    role: z.nativeEnum(UserRole),
  })
  .strict();

export type CreateUserInput = z.infer<typeof createUserSchema>;
