import { z } from "zod";
import { TicketPriority, TicketStatus } from "@prisma/client";

export const REOPEN_REASON_CODES = [
  "ISSUE_NOT_FIXED",
  "ISSUE_RECURRED",
  "INCORRECT_RESOLUTION",
  "OTHER",
] as const;

export const createTicketSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Title must contain at least 3 characters.")
      .max(150, "Title cannot exceed 150 characters."),

    description: z
      .string()
      .trim()
      .min(1, "Description is required.")
      .max(5000, "Description cannot exceed 5000 characters."),

    priority: z.nativeEnum(TicketPriority).optional(),
    propertyId: z.string().uuid("Invalid propertyId.").optional(),
    unitId: z.string().uuid("Invalid unitId.").optional(),
  })
  .strict();

export type CreateTicketInput = z.infer<typeof createTicketSchema>;

export const updateTicketStatusSchema = z
  .object({
    status: z.nativeEnum(TicketStatus),
    reasonCode: z.enum(REOPEN_REASON_CODES).optional(),
  })
  .strict();

export const assignTicketSchema = z
  .object({
    technicianId: z.string().trim().min(1, "A valid technicianId is required."),
  })
  .strict();

export const mergeTicketSchema = z
  .object({
    originalTicketId: z
      .string()
      .trim()
      .min(1, "A valid originalTicketId is required."),
  })
  .strict();
