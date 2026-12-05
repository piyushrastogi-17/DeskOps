import { z } from "zod";

export const createSkillSchema = z
  .object({
    name: z.string().trim().min(2, "Skill name must be at least 2 characters.").max(80),
  })
  .strict();

export const createTechnicianSchema = z
  .object({
    userId: z.string().uuid("A valid userId is required."),
    skillIds: z.array(z.string().uuid()).optional(),
    propertyIds: z.array(z.string().uuid()).optional(),
  })
  .strict();

export const setTechnicianSkillsSchema = z
  .object({
    skillIds: z.array(z.string().uuid()),
  })
  .strict();

export const addTechnicianSkillSchema = z
  .object({
    skillId: z.string().uuid("A valid skillId is required."),
  })
  .strict();

export const setTechnicianPropertiesSchema = z
  .object({
    propertyIds: z.array(z.string().uuid()),
  })
  .strict();

export const addTechnicianPropertySchema = z
  .object({
    propertyId: z.string().uuid("A valid propertyId is required."),
  })
  .strict();

export type CreateSkillInput = z.infer<typeof createSkillSchema>;
export type CreateTechnicianInput = z.infer<typeof createTechnicianSchema>;
