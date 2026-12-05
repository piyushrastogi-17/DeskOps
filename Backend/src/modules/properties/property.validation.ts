import { z } from "zod";

export const createPropertySchema = z
  .object({
    name: z.string().trim().min(2, "Property name must be at least 2 characters.").max(120),
    address: z.string().trim().min(3, "Address must be at least 3 characters.").max(300),
  })
  .strict();

export const updatePropertySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    address: z.string().trim().min(3).max(300).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update.",
  });

export type CreatePropertyInput = z.infer<typeof createPropertySchema>;
export type UpdatePropertyInput = z.infer<typeof updatePropertySchema>;
