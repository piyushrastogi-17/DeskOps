import "./config/env";
import { initSentry, captureBackendException, isSentryEnabled } from "./config/sentry";

import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import swaggerUi from "swagger-ui-express";
import { ZodError } from "zod";
import { UserRole } from "@prisma/client";
import prisma from "./config/database";
import { checkRedisHealth } from "./config/redis";
import { logger } from "./config/logger";
import { AppError } from "./utils/app-error";
import corsMiddleware from "./config/cors";
import {
  requestIdMiddleware,
  httpLoggerMiddleware,
} from "./middlewares/request-id.middleware";
import { authenticate, allowRoles } from "./middlewares/auth.middleware";
import { requireTenant } from "./middlewares/tenant.middleware";
import { webhookRateLimiter } from "./middlewares/rate-limit.middleware";
import { openApiSpec } from "./docs/openapi";

import authRoutes from "./modules/auth/auth.routes";
import ticketRoutes from "./modules/tickets/ticket.routes";
import commentRoutes from "./modules/comments/comment.routes";
import propertyRoutes from "./modules/properties/property.routes";
import unitRoutes from "./modules/units/unit.routes";
import residentRoutes from "./modules/residents/resident.routes";
import technicianRoutes from "./modules/technicians/technician.routes";
import skillRoutes from "./modules/technicians/skill.routes";
import userRoutes from "./modules/users/user.routes";
import { localStorageRouter } from "./modules/attachments/attachment.routes";
import emailIngestionRoutes from "./modules/email-ingestion/email-ingestion.routes";
import auditRoutes from "./modules/audit/audit.routes";
import deadLetterRoutes from "./modules/dead-letter/dead-letter.routes";

initSentry();

const app = express();

app.set("trust proxy", 1);
app.use(requestIdMiddleware);
app.use(
  helmet({
    // Allow Swagger UI assets at /docs while keeping strict defaults elsewhere
    contentSecurityPolicy: false,
  }),
);
app.use(corsMiddleware);
app.use(httpLoggerMiddleware);
app.use(cookieParser());

// Local presigned storage upload/download routes (must run before express.json() for binary PUTs)
app.use("/api/v1/attachments/storage", localStorageRouter);

app.use(express.json({ limit: "2mb" }));

// Liveness endpoints (process health)
const healthHandler = (_req: express.Request, res: express.Response) => {
  res.status(200).json({
    success: true,
    status: "ok",
    message: "DeskOps backend is running!",
    timestamp: new Date().toISOString(),
  });
};

// Readiness endpoints (dependency checks: PostgreSQL + Redis if configured)
const readyHandler = async (_req: express.Request, res: express.Response) => {
  let dbHealthy = false;
  let dbError: string | undefined;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbHealthy = true;
  } catch (error) {
    dbError = error instanceof Error ? error.message : "Database unreachable";
  }

  const redisStatus = await checkRedisHealth();
  const redisReady = !redisStatus.configured || redisStatus.connected;
  const ready = dbHealthy && redisReady;

  return res.status(ready ? 200 : 503).json({
    success: ready,
    status: ready ? "ready" : "degraded",
    dependencies: {
      database: { status: dbHealthy ? "up" : "down", ...(dbError ? { error: dbError } : {}) },
      redis: {
        status: !redisStatus.configured
          ? "not_configured"
          : redisStatus.connected
            ? "up"
            : "down",
        ...(redisStatus.error ? { error: redisStatus.error } : {}),
      },
      sentry: { enabled: isSentryEnabled() },
    },
    timestamp: new Date().toISOString(),
  });
};

app.get("/health", healthHandler);
app.get("/api/v1/health", healthHandler);
app.get("/ready", readyHandler);
app.get("/api/v1/ready", readyHandler);

// OpenAPI / Swagger UI (NFR-04)
// OpenAPI / Swagger UI (Development only)
if (process.env.NODE_ENV !== "production") {
  app.get("/docs/openapi.json", (_req, res) => {
    res.status(200).json(openApiSpec);
  });

  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));
}

// Versioned REST API (/api/v1)
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/tickets", ticketRoutes);
app.use("/api/v1/comments", commentRoutes);
app.use("/api/v1/properties", propertyRoutes);
app.use("/api/v1/units", unitRoutes);
app.use("/api/v1/residents", residentRoutes);
app.use("/api/v1/technicians", technicianRoutes);
app.use("/api/v1/skills", skillRoutes);
app.use("/api/v1/users", userRoutes);
app.use("/api/v1/webhooks", webhookRateLimiter, emailIngestionRoutes);
app.use("/api/v1/audit", auditRoutes);
app.use("/api/v1/admin/dead-letter", deadLetterRoutes);

// Observability test-error endpoint (Admin-only, NFR-08 Sentry verification)
app.post(
  "/api/v1/observability/test-error",
  authenticate,
  requireTenant,
  allowRoles(UserRole.ORGANIZATION_ADMIN),
  (req, _res, next) => {
    const testError = new Error(
      `DeskOps observability verification error (org=${req.tenant!.organizationId}, requestId=${req.requestId})`,
    );
    next(testError);
  },
);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: "ROUTE_NOT_FOUND",
      message: "Route not found.",
      requestId: req.requestId,
    },
  });
});

// Centralized error handler (NFR-04 uniform error format, NFR-07/08 safe error handling & Sentry)
app.use(
  (
    error: Error,
    req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Validation failed.",
          requestId: req.requestId,
          details: error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        },
      });
    }

    if (error instanceof AppError) {
      return res.status(error.statusCode).json({
        success: false,
        error: {
          code: "APP_ERROR",
          message: error.message,
          requestId: req.requestId,
        },
      });
    }

    const sentryEventId = captureBackendException(error, {
      requestId: req.requestId,
      organizationId: req.auth?.organizationId,
      userId: req.auth?.userId,
      path: req.originalUrl,
    });

    logger.error(
      {
        err: error,
        requestId: req.requestId,
        organizationId: req.auth?.organizationId,
        path: req.originalUrl,
        sentryEventId,
      },
      "Unhandled server error",
    );

    return res.status(500).json({
      success: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal server error.",
        requestId: req.requestId,
        ...(sentryEventId ? { sentryEventId } : {}),
      },
    });
  },
);

export default app;
