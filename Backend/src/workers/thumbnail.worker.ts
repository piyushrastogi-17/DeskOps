import { Worker, type Job } from "bullmq";
import { AttachmentStatus } from "@prisma/client";
import prisma from "../config/database";
import { logger } from "../config/logger";
import { createRedisConnection } from "../config/redis";
import {
  THUMBNAIL_QUEUE_NAME,
  processThumbnailJob,
  recordDeadLetterJob,
  type ThumbnailJobPayload,
} from "../queues/thumbnail.queue";

export function startThumbnailWorker(): Worker<ThumbnailJobPayload> {
  const worker = new Worker<ThumbnailJobPayload>(
    THUMBNAIL_QUEUE_NAME,
    async (job: Job<ThumbnailJobPayload>) => {
      logger.info(
        {
          jobId: job.id,
          attempt: job.attemptsMade + 1,
          organizationId: job.data.organizationId,
          attachmentId: job.data.attachmentId,
        },
        "Processing thumbnail job",
      );

      const result = await processThumbnailJob(job.data);

      logger.info(
        {
          jobId: job.id,
          thumbnailKey: result.thumbnailKey,
          skipped: result.skipped,
        },
        "Thumbnail job completed",
      );

      return result;
    },
    {
      connection: createRedisConnection(),
      concurrency: 4,
      lockDuration: 30_000,
      stalledInterval: 15_000,
      maxStalledCount: 3,
    },
  );

  worker.on("failed", async (job, error) => {
    if (!job) return;
    const maxAttempts = job.opts.attempts ?? 1;
    const isFinalFailure = job.attemptsMade >= maxAttempts;

    logger.error(
      {
        jobId: job.id,
        attemptsMade: job.attemptsMade,
        maxAttempts,
        isFinalFailure,
        error: error.message,
      },
      "Thumbnail job failed",
    );

    if (isFinalFailure) {
      await prisma.attachment.updateMany({
        where: {
          id: job.data.attachmentId,
          organizationId: job.data.organizationId,
        },
        data: {
          status: AttachmentStatus.FAILED,
          failureReason: error.message,
        },
      });

      await recordDeadLetterJob({
        organizationId: job.data.organizationId,
        queueName: THUMBNAIL_QUEUE_NAME,
        jobId: String(job.id ?? job.data.attachmentId),
        jobName: job.name,
        payload: job.data as unknown as Record<string, unknown>,
        errorMessage: error.message,
        attemptsMade: job.attemptsMade,
      });
    }
  });

  worker.on("stalled", (jobId) => {
    logger.warn({ jobId }, "Thumbnail job stalled and will be recovered");
  });

  return worker;
}
