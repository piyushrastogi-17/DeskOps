import * as Sentry from "@sentry/node";
import { env } from "./env";
import { logger } from "./logger";

let sentryInitialized = false;

export function initSentry(): boolean {
  if (sentryInitialized) return true;
  if (!env.SENTRY_DSN) {
    return false;
  }

  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    tracesSampleRate: env.NODE_ENV === "production" ? 0.2 : 1.0,
  });

  sentryInitialized = true;
  logger.info("Sentry observability initialized for backend");
  return true;
}

export function isSentryEnabled(): boolean {
  return sentryInitialized;
}

export function captureBackendException(
  error: unknown,
  context?: {
    requestId?: string;
    organizationId?: string;
    userId?: string;
    path?: string;
  },
): string | null {
  if (!sentryInitialized) {
    return null;
  }

  return Sentry.withScope((scope) => {
    if (context?.requestId) scope.setTag("requestId", context.requestId);
    if (context?.organizationId) {
      scope.setTag("organizationId", context.organizationId);
    }
    if (context?.userId) scope.setUser({ id: context.userId });
    if (context?.path) scope.setContext("request", { path: context.path });
    return Sentry.captureException(error);
  });
}
