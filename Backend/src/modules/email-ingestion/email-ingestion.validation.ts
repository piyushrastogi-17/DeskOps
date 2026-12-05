import { z } from "zod";

export const inboundEmailSchema = z
  .object({
    messageId: z
      .string()
      .trim()
      .min(3, "messageId is required.")
      .max(255),
    organizationId: z.string().uuid().optional(),
    to: z.string().trim().email("A valid recipient email address is required."),
    from: z.string().trim().email("A valid sender email address is required."),
    fromName: z.string().trim().max(120).optional(),
    subject: z.string().trim().min(1, "Email subject is required.").max(250),
    textBody: z
      .string()
      .trim()
      .min(1, "Email message body is required.")
      .max(10000),
  })
  .strict();

export type InboundEmailInput = z.infer<typeof inboundEmailSchema>;
