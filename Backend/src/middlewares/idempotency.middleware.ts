import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../config/database";

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function computeRequestHash(method: string, path: string, body: unknown): string {
  const payload = JSON.stringify({ method, path, body: body ?? null });
  return crypto.createHash("sha256").update(payload).digest("hex");
}

export async function idempotencyMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const rawKey = req.headers["idempotency-key"];
  if (typeof rawKey !== "string" || !rawKey.trim()) {
    return next();
  }

  const key = rawKey.trim();
  if (key.length > 128) {
    return res.status(400).json({
      success: false,
      error: {
        code: "INVALID_IDEMPOTENCY_KEY",
        message: "Idempotency-Key header cannot exceed 128 characters.",
        requestId: req.requestId,
      },
    });
  }

  const organizationId = req.auth?.organizationId;
  if (!organizationId) {
    return next();
  }

  const requestHash = computeRequestHash(req.method, req.originalUrl, req.body);

  try {
    const existing = await prisma.idempotencyKey.findUnique({
      where: {
        organizationId_key: {
          organizationId,
          key,
        },
      },
    });

    if (existing && existing.expiresAt > new Date()) {
      if (existing.requestHash !== requestHash) {
        return res.status(422).json({
          success: false,
          error: {
            code: "IDEMPOTENCY_CONFLICT",
            message:
              "Idempotency-Key was already used with a different request payload.",
            requestId: req.requestId,
          },
        });
      }

      res.setHeader("Idempotency-Replayed", "true");
      return res.status(existing.statusCode).json(existing.responseBody);
    }

    if (existing && existing.expiresAt <= new Date()) {
      await prisma.idempotencyKey
        .delete({ where: { id: existing.id } })
        .catch(() => {});
    }

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        void prisma.idempotencyKey
          .create({
            data: {
              organizationId,
              key,
              method: req.method,
              path: req.originalUrl,
              requestHash,
              statusCode: res.statusCode,
              responseBody: body as Prisma.InputJsonValue,
              expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
            },
          })
          .catch(() => {
            // Ignore race on concurrent identical key
          });
      }
      return originalJson(body);
    }) as Response["json"];

    return next();
  } catch (error) {
    return next(error);
  }
}
