import { Queue } from "bullmq";
import sharp from "sharp";
import { AttachmentStatus, DeadLetterStatus } from "@prisma/client";
import prisma from "../config/database";
import { env } from "../config/env";
import { logger } from "../config/logger";
import { createRedisConnection, isRedisConfigured } from "../config/redis";
import {
  getObjectBuffer,
  putObjectBuffer,
} from "../services/storage.service";
import { detectFileSignature, isImageMimeType } from "../utils/file-signature";
import { emitTicketEvent } from "../sockets/ticket.socket";

export const THUMBNAIL_QUEUE_NAME = "attachment-thumbnails";
export const DEAD_LETTER_QUEUE_NAME = "dead-letter";

export interface ThumbnailJobPayload {
  organizationId: string;
  ticketId: string;
  attachmentId: string;
  storageKey: string;
}

export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: {
    type: "exponential" as const,
    delay: 1000,
  },
  removeOnComplete: 100,
  removeOnFail: false,
};

let thumbnailQueue: Queue<ThumbnailJobPayload> | null = null;
let deadLetterQueue: Queue | null = null;

export function getThumbnailQueue(): Queue<ThumbnailJobPayload> | null {
  if (!isRedisConfigured()) return null;
  if (!thumbnailQueue) {
    thumbnailQueue = new Queue<ThumbnailJobPayload>(THUMBNAIL_QUEUE_NAME, {
      connection: createRedisConnection(),
      defaultJobOptions: DEFAULT_JOB_OPTIONS,
    });
  }
  return thumbnailQueue;
}

export function getDeadLetterQueue(): Queue | null {
  if (!isRedisConfigured()) return null;
  if (!deadLetterQueue) {
    deadLetterQueue = new Queue(DEAD_LETTER_QUEUE_NAME, {
      connection: createRedisConnection(),
    });
  }
  return deadLetterQueue;
}

export async function recordDeadLetterJob(params: {
  organizationId: string;
  queueName: string;
  jobId: string;
  jobName: string;
  payload: Record<string, unknown>;
  errorMessage: string;
  attemptsMade: number;
}) {
  const dlq = getDeadLetterQueue();
  if (dlq) {
    await dlq
      .add("dead-letter", params, {
        jobId: `dlq-${params.queueName}-${params.jobId}`,
      })
      .catch((err) => {
        logger.error({ err }, "Failed to push job to Redis dead-letter queue");
      });
  }

  return prisma.deadLetterJob.create({
    data: {
      organizationId: params.organizationId,
      queueName: params.queueName,
      jobId: params.jobId,
      jobName: params.jobName,
      payload: params.payload as object,
      errorMessage: params.errorMessage,
      attemptsMade: params.attemptsMade,
      status: DeadLetterStatus.FAILED,
    },
  });
}

/**
 * Idempotent thumbnail processor used by the BullMQ worker (and inline fallback
 * when Redis is not configured in local dev/test).
 */
export async function processThumbnailJob(
  payload: ThumbnailJobPayload,
): Promise<{ thumbnailKey: string | null; skipped: boolean }> {
  const attachment = await prisma.attachment.findFirst({
    where: {
      id: payload.attachmentId,
      organizationId: payload.organizationId,
      ticketId: payload.ticketId,
    },
  });

  if (!attachment) {
    throw new Error("Attachment record not found for tenant.");
  }

  // Idempotency: if thumbnail already exists and status is READY, skip duplicate work.
  if (attachment.thumbnailKey && attachment.status === AttachmentStatus.READY) {
    return { thumbnailKey: attachment.thumbnailKey, skipped: true };
  }

  const fileBuffer = await getObjectBuffer(payload.storageKey);
  if (!fileBuffer) {
    throw new Error("Uploaded attachment file is missing from storage.");
  }

  if (fileBuffer.length > env.ATTACHMENT_MAX_BYTES) {
    throw new Error("Attachment exceeds configured maximum size.");
  }

  const detectedType = detectFileSignature(fileBuffer);
  if (!detectedType || !isImageMimeType(detectedType)) {
    throw new Error(
      `Attachment is not a supported image for thumbnail generation (detected: ${detectedType ?? "unknown"}).`,
    );
  }

  const thumbnailBuffer = await sharp(fileBuffer)
    .rotate()
    .resize({
      width: env.THUMBNAIL_MAX_WIDTH,
      height: env.THUMBNAIL_MAX_HEIGHT,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 80 })
    .toBuffer();

  const thumbnailKey = `tenants/${payload.organizationId}/tickets/${payload.ticketId}/thumbnails/${payload.attachmentId}.webp`;
  await putObjectBuffer(thumbnailKey, thumbnailBuffer, "image/webp");

  await prisma.attachment.updateMany({
    where: {
      id: payload.attachmentId,
      organizationId: payload.organizationId,
    },
    data: {
      thumbnailKey,
      status: AttachmentStatus.READY,
      failureReason: null,
    },
  });

  emitTicketEvent({
    organizationId: payload.organizationId,
    ticketId: payload.ticketId,
    event: "ticket:attachment_added",
    payload: {
      attachmentId: payload.attachmentId,
      status: AttachmentStatus.READY,
      hasThumbnail: true,
    },
  });

  return { thumbnailKey, skipped: false };
}

export async function enqueueThumbnailJob(
  payload: ThumbnailJobPayload,
  options?: { isReplay?: boolean },
): Promise<{ mode: "bullmq" | "inline"; jobId: string }> {
  const baseJobId = `thumb-${payload.organizationId}-${payload.attachmentId}`;
  const jobId = options?.isReplay
    ? `${baseJobId}-replay-${Date.now()}`
    : baseJobId;
  const queue = env.NODE_ENV === "test" ? null : getThumbnailQueue();

  if (queue) {
    try {
      await queue.add("generate-thumbnail", payload, {
        ...DEFAULT_JOB_OPTIONS,
        jobId,
      });
      return { mode: "bullmq", jobId };
    } catch (error) {
      logger.warn(
        { err: error, jobId },
        "Failed to enqueue thumbnail job to Redis; falling back to inline processing.",
      );
    }
  }

  // Safe local/test fallback when Redis is not configured
  try {
    await processThumbnailJob(payload);
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Thumbnail processing failed";
    await prisma.attachment.updateMany({
      where: {
        id: payload.attachmentId,
        organizationId: payload.organizationId,
      },
      data: {
        status: AttachmentStatus.FAILED,
        failureReason: errorMessage,
      },
    });
    await recordDeadLetterJob({
      organizationId: payload.organizationId,
      queueName: THUMBNAIL_QUEUE_NAME,
      jobId,
      jobName: "generate-thumbnail",
      payload: payload as unknown as Record<string, unknown>,
      errorMessage,
      attemptsMade: 1,
    });
  }

  return { mode: "inline", jobId };
}

export async function closeQueues(): Promise<void> {
  if (thumbnailQueue) {
    await thumbnailQueue.close().catch(() => {});
    thumbnailQueue = null;
  }
  if (deadLetterQueue) {
    await deadLetterQueue.close().catch(() => {});
    deadLetterQueue = null;
  }
}
