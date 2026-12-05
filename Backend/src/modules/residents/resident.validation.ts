import { z } from "zod";

export const createResidentSchema = z
  .object({
    unitId: z.string().uuid("A valid unitId is required."),
    userId: z.string().uuid().optional(),
    name: z.string().trim().min(2, "Name must be at least 2 characters.").max(120),
    email: z
      .string()
      .trim()
      .email("A valid email is required.")
      .transform((value) => value.toLowerCase()),
    phone: z.string().trim().max(30).optional(),
    stayStart: z.string().datetime().optional(),
    stayEnd: z.string().datetime().optional(),
  })
  .strict();

export const updateResidentSchema = z
  .object({
    unitId: z.string().uuid().optional(),
    userId: z.string().uuid().nullable().optional(),
    name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    stayStart: z.string().datetime().nullable().optional(),
    stayEnd: z.string().datetime().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update.",
  });

export type CreateResidentInput = z.infer<typeof createResidentSchema>;
export type UpdateResidentInput = z.infer<typeof updateResidentSchema>;
