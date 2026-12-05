import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import pinoHttp from "pino-http";
import { logger } from "../config/logger";

export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const incoming = req.headers["x-request-id"];
  const requestId =
    typeof incoming === "string" &&
    incoming.trim().length > 0 &&
    incoming.length <= 128
      ? incoming.trim()
      : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
}

export const httpLoggerMiddleware = pinoHttp({
  logger,
  genReqId: (req) => (req as Request).requestId || crypto.randomUUID(),
  customProps: (req) => {
    const expressReq = req as Request;
    return {
      requestId: expressReq.requestId,
      organizationId: expressReq.auth?.organizationId,
      userId: expressReq.auth?.userId,
    };
  },
  customLogLevel: (_req, res, err) => {
    if (res.statusCode >= 500 || err) return "error";
    if (res.statusCode >= 400) return "warn";
    return "info";
  },
});
