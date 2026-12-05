import http from "node:http";
import type { Worker } from "bullmq";
import app from "./app";
import { env } from "./config/env";
import { logger } from "./config/logger";
import prisma from "./config/database";
import { closeRedis, isRedisConfigured } from "./config/redis";
import { closeQueues, type ThumbnailJobPayload } from "./queues/thumbnail.queue";
import { initSocketServer } from "./sockets/socket";
import { startThumbnailWorker } from "./workers/thumbnail.worker";

const PORT = env.PORT;
const HOST = env.NODE_ENV === "production" ? "0.0.0.0" : undefined;
const httpServer = http.createServer(app);
const io = initSocketServer(httpServer);

let embeddedWorker: Worker<ThumbnailJobPayload> | null = null;

if (env.ENABLE_EMBEDDED_WORKER) {
  if (isRedisConfigured()) {
    embeddedWorker = startThumbnailWorker();
    logger.info("Embedded BullMQ thumbnail worker started inside API process");
  } else {
    logger.warn(
      "ENABLE_EMBEDDED_WORKER=true but REDIS_URL is not configured; falling back to inline processing.",
    );
  }
}

if (env.NODE_ENV === "production" && env.STORAGE_PROVIDER === "local") {
  logger.warn(
    "STORAGE_PROVIDER is set to 'local' in production. Local container filesystems are ephemeral; configure S3/Cloudflare R2 for persistent attachments.",
  );
}

const onListening = () => {
  logger.info(
    {
      host: HOST ?? "::",
      port: PORT,
      env: env.NODE_ENV,
      storageProvider: env.STORAGE_PROVIDER,
      redisConfigured: isRedisConfigured(),
      embeddedWorker: Boolean(embeddedWorker),
    },
    `DeskOps server running on ${HOST ?? "localhost"}:${PORT}`,
  );
};

if (HOST) {
  httpServer.listen(PORT, HOST, onListening);
} else {
  httpServer.listen(PORT, onListening);
}

async function shutdown(signal: string) {
  logger.info({ signal }, "Graceful shutdown initiated");

  httpServer.close(async () => {
    try {
      if (embeddedWorker) {
        await embeddedWorker.close();
      }
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await closeQueues();
      await closeRedis();
      await prisma.$disconnect();
      logger.info("DeskOps server shut down cleanly");
      process.exit(0);
    } catch (error) {
      logger.error({ err: error }, "Error during graceful shutdown");
      process.exit(1);
    }
  });

  // Force exit safeguard after 10 seconds
  setTimeout(() => {
    logger.error("Forced shutdown after timeout");
    process.exit(1);
  }, 10_000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
