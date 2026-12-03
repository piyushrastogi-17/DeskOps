import { z } from "zod";
import { TicketPriority, TicketStatus } from "@prisma/client";

export const REOPEN_REASON_CODES = [
  "NOT_FIXED",
  "CAME_BACK",
  "PARTLY_DONE",
  "CAUSED_NEW_PROBLEM",
  "MARKED_RESOLVED_BY_MISTAKE",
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
  status: z
    .nativeEnum(TicketStatus)
    // Assigning needs a technician and reopening needs a reason, so each has
    // its own endpoint.
    .refine((status) => status !== TicketStatus.ASSIGNED, {
      message: "Use the assign or reopen endpoint to move a ticket to ASSIGNED.",
    }),
}).strict();

export const reopenTicketSchema = z.object({
  reasonCode: z.enum(REOPEN_REASON_CODES),
}).strict();

export type ReopenReasonCode = (typeof REOPEN_REASON_CODES)[number];