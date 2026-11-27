import { z } from "zod";

export const createCommentSchema = z.object({
  content: z.string().trim().min(1, "Comment cannot be empty"),
  isInternal: z.boolean().default(false),
});

export type CreateCommentInput = z.infer<typeof createCommentSchema>;