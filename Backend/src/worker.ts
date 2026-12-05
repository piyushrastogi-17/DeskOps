import "./config/env";
import { logger } from "./config/logger";
import { isRedisConfigured, closeRedis } from "./config/redis";
import { closeQueues } from "./queues/thumbnail.queue";
import { startThumbnailWorker } from "./workers/thumbnail.worker";
import prisma from "./config/database";

if (!isRedisConfigured()) {
  logger.error("REDIS_URL is required to run the DeskOps background worker.");
  process.exit(1);
}

const worker = startThumbnailWorker();
logger.info("DeskOps BullMQ thumbnail worker started");

async function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down DeskOps background worker...");
  await worker.close();
  await closeQueues();
  await closeRedis();
  await prisma.$disconnect();
  logger.info("DeskOps background worker stopped cleanly.");
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
