import { z } from "zod";
import { TicketPriority, TicketStatus } from "@prisma/client";

export const REOPEN_REASON_CODES = [
  "ISSUE_NOT_FIXED",
  "ISSUE_RECURRED",
  "INCORRECT_RESOLUTION",
  "OTHER",
] as const;

export const createTicketSchema = z.object({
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
}).strict();

export type CreateTicketInput = z.infer<
  typeof createTicketSchema
>;

export const updateTicketStatusSchema = z.object({
  status: z.nativeEnum(TicketStatus),
  reasonCode: z.enum(REOPEN_REASON_CODES).optional(),
}).strict();