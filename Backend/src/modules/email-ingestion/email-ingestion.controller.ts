import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { EmailIngestionAction } from "@prisma/client";
import { env } from "../../config/env";
import { AppError } from "../../utils/app-error";
import { inboundEmailSchema } from "./email-ingestion.validation";
import * as emailIngestionService from "./email-ingestion.service";

function verifyWebhookSecret(req: Request) {
  if (!env.EMAIL_WEBHOOK_SECRET) {
    return;
  }

  const provided = req.headers["x-webhook-secret"];
  if (typeof provided !== "string") {
    throw new AppError("Missing webhook authentication header.", 401);
  }

  const a = Buffer.from(provided);
  const b = Buffer.from(env.EMAIL_WEBHOOK_SECRET);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new AppError("Invalid webhook authentication secret.", 401);
  }
}

export async function handleInboundEmailWebhook(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    verifyWebhookSecret(req);
    const input = inboundEmailSchema.parse(req.body);
    const result = await emailIngestionService.processInboundEmail(input);

    const statusCode =
      !result.deduplicated &&
      result.action === EmailIngestionAction.TICKET_CREATED
        ? 201
        : 200;

    return res.status(statusCode).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
