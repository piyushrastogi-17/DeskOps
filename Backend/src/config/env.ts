import dotenv from "dotenv";

dotenv.config();

function requiredEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function optionalInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function stripTrailingSlashes(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function parseSameSite(
  raw: string | undefined,
  nodeEnv: string,
): "strict" | "lax" | "none" {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === "strict" || normalized === "lax" || normalized === "none") {
    return normalized;
  }
  // Cross-origin HTTPS deployments (e.g. Render static site + Render web service)
  // require SameSite=None; Secure so refresh cookies are sent across origins.
  return nodeEnv === "production" ? "none" : "strict";
}

const nodeEnv = process.env.NODE_ENV || "development";
const port = Number(process.env.PORT) || 5000;
const clientUrl = stripTrailingSlashes(
  process.env.CLIENT_URL || "http://localhost:5173",
);
const extraOrigins = (process.env.CORS_ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => stripTrailingSlashes(origin))
  .filter(Boolean);

const apiPublicUrl = stripTrailingSlashes(
  process.env.API_PUBLIC_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    `http://localhost:${port}`,
);

const s3Bucket = process.env.S3_BUCKET || "";
const s3AccessKeyId = process.env.S3_ACCESS_KEY_ID || "";
const s3SecretAccessKey = process.env.S3_SECRET_ACCESS_KEY || "";
const hasS3Credentials = Boolean(s3Bucket && s3AccessKeyId && s3SecretAccessKey);

export const env = {
  PORT: port,
  NODE_ENV: nodeEnv,
  LOG_LEVEL:
    process.env.LOG_LEVEL || (nodeEnv === "test" ? "silent" : "info"),
  DATABASE_URL: requiredEnv("DATABASE_URL"),
  CLIENT_URL: clientUrl,
  CORS_ALLOWED_ORIGINS: [...new Set([clientUrl, ...extraOrigins])],
  API_PUBLIC_URL: apiPublicUrl,
  JWT_ACCESS_SECRET: requiredEnv("JWT_ACCESS_SECRET"),
  JWT_REFRESH_SECRET: requiredEnv("JWT_REFRESH_SECRET"),
  ACCESS_TOKEN_EXPIRES_IN: process.env.ACCESS_TOKEN_EXPIRES_IN || "15m",
  REFRESH_TOKEN_EXPIRES_IN: process.env.REFRESH_TOKEN_EXPIRES_IN || "7d",
  COOKIE_SAME_SITE: parseSameSite(process.env.COOKIE_SAME_SITE, nodeEnv),

  // Redis / BullMQ (required in production; supports rediss:// TLS for Upstash)
  REDIS_URL: process.env.REDIS_URL || "",
  ENABLE_EMBEDDED_WORKER: process.env.ENABLE_EMBEDDED_WORKER === "true",

  // Storage (S3-compatible Cloudflare R2 / AWS S3, or signed local fallback in dev/test)
  STORAGE_PROVIDER: (
    process.env.STORAGE_PROVIDER || (hasS3Credentials ? "s3" : "local")
  ) as "s3" | "local",
  S3_ENDPOINT: process.env.S3_ENDPOINT || "",
  S3_REGION: process.env.S3_REGION || "auto",
  S3_BUCKET: s3Bucket,
  S3_ACCESS_KEY_ID: s3AccessKeyId,
  S3_SECRET_ACCESS_KEY: s3SecretAccessKey,
  S3_FORCE_PATH_STYLE: process.env.S3_FORCE_PATH_STYLE === "true",
  LOCAL_STORAGE_DIR: process.env.LOCAL_STORAGE_DIR || ".uploads",

  // Attachments
  ATTACHMENT_MAX_BYTES: optionalInt("ATTACHMENT_MAX_BYTES", 10 * 1024 * 1024),
  THUMBNAIL_MAX_WIDTH: optionalInt("THUMBNAIL_MAX_WIDTH", 320),
  THUMBNAIL_MAX_HEIGHT: optionalInt("THUMBNAIL_MAX_HEIGHT", 320),
  PRESIGNED_URL_TTL_SECONDS: optionalInt("PRESIGNED_URL_TTL_SECONDS", 300),

  // Inbound Email Webhook
  EMAIL_WEBHOOK_SECRET: process.env.EMAIL_WEBHOOK_SECRET || "",

  // Observability
  SENTRY_DSN: process.env.SENTRY_DSN || "",
};
