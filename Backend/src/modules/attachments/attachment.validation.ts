import { z } from "zod";
import { ALLOWED_MIME_TYPES } from "../../utils/file-signature";
import { env } from "../../config/env";

export const presignAttachmentSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(1, "fileName is required.")
      .max(200, "fileName is too long."),
    contentType: z.enum(ALLOWED_MIME_TYPES, {
      error: "Only PNG, JPEG, WEBP, GIF images and PDF files are permitted.",
    }),
    sizeBytes: z
      .number()
      .int()
      .positive("sizeBytes must be a positive integer.")
      .max(
        env.ATTACHMENT_MAX_BYTES,
        `File size cannot exceed ${env.ATTACHMENT_MAX_BYTES} bytes.`,
      ),
  })
  .strict();

export type PresignAttachmentInput = z.infer<typeof presignAttachmentSchema>;
