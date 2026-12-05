import { z } from "zod";

export const createUnitSchema = z
  .object({
    propertyId: z.string().uuid("A valid propertyId is required."),
    label: z.string().trim().min(1, "Unit label is required.").max(60),
    floor: z.number().int().min(-10).max(200).optional(),
  })
  .strict();

export const createUnitForPropertySchema = z
  .object({
    label: z.string().trim().min(1, "Unit label is required.").max(60),
    floor: z.number().int().min(-10).max(200).optional(),
  })
  .strict();

export const updateUnitSchema = z
  .object({
    label: z.string().trim().min(1).max(60).optional(),
    floor: z.number().int().min(-10).max(200).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update.",
  });

export type CreateUnitInput = z.infer<typeof createUnitSchema>;
export type UpdateUnitInput = z.infer<typeof updateUnitSchema>;
