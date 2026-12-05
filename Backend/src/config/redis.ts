import IORedis from "ioredis";
import { env } from "./env";

let sharedRedis: IORedis | null = null;

export function isRedisConfigured(): boolean {
  return Boolean(env.REDIS_URL);
}

export function createRedisConnection(): IORedis {
  if (!env.REDIS_URL) {
    throw new Error("REDIS_URL is not configured.");
  }

  return new IORedis(env.REDIS_URL, {
    maxRetriesPerRequest: null, // Required by BullMQ
    enableReadyCheck: true,
    lazyConnect: false,
  });
}

export function getSharedRedis(): IORedis | null {
  if (!env.REDIS_URL) {
    return null;
  }
  if (!sharedRedis) {
    sharedRedis = createRedisConnection();
  }
  return sharedRedis;
}

export async function checkRedisHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  error?: string;
}> {
  if (!env.REDIS_URL) {
    return { configured: false, connected: false };
  }

  try {
    const client = getSharedRedis();
    if (!client) return { configured: false, connected: false };
    const pong = await Promise.race([
      client.ping(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Redis ping timeout")), 2000),
      ),
    ]);
    return { configured: true, connected: pong === "PONG" };
  } catch (error) {
    return {
      configured: true,
      connected: false,
      error: error instanceof Error ? error.message : "Redis unreachable",
    };
  }
}

export async function closeRedis(): Promise<void> {
  if (sharedRedis) {
    await sharedRedis.quit().catch(() => {});
    sharedRedis = null;
  }
}
