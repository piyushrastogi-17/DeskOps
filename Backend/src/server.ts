import http from "node:http";
import app from "./app";
import { env } from "./config/env";
import { logger } from "./config/logger";
import prisma from "./config/database";
import { closeRedis } from "./config/redis";
import { closeQueues } from "./queues/thumbnail.queue";
import { initSocketServer } from "./sockets/socket";

const PORT = env.PORT;
const httpServer = http.createServer(app);
const io = initSocketServer(httpServer);

httpServer.listen(PORT, () => {
  logger.info({ port: PORT, env: env.NODE_ENV }, `DeskOps server running on port ${PORT}`);
});

async function shutdown(signal: string) {
  logger.info({ signal }, "Graceful shutdown initiated");

  httpServer.close(async () => {
    try {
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
