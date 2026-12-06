import { AttachmentStatus, DeadLetterStatus } from "@prisma/client";
import prisma from "../../config/database";
import { AppError } from "../../utils/app-error";
import {
  THUMBNAIL_QUEUE_NAME,
  enqueueThumbnailJob,
  type ThumbnailJobPayload,
} from "../../queues/thumbnail.queue";

export async function listDeadLetterJobs(
  organizationId: string,
  status?: DeadLetterStatus,
) {
  return prisma.deadLetterJob.findMany({
    where: {
      organizationId,
      ...(status ? { status } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function replayDeadLetterJob(
  organizationId: string,
  deadLetterJobId: string,
  actorId: string,
) {
  const job = await prisma.deadLetterJob.findFirst({
    where: {
      id: deadLetterJobId,
      organizationId,
    },
  });

  if (!job) {
    throw new AppError("Dead-letter job not found.", 404);
  }

  if (job.queueName === THUMBNAIL_QUEUE_NAME) {
    const payload = job.payload as unknown as ThumbnailJobPayload;
    if (payload.organizationId !== organizationId) {
      throw new AppError("Dead-letter job not found.", 404);
    }
    await prisma.attachment.updateMany({
      where: {
        id: payload.attachmentId,
        organizationId,
      },
      data: {
        status: AttachmentStatus.PROCESSING,
        failureReason: null,
      },
    });
    await enqueueThumbnailJob(payload, { isReplay: true });
  }

  const updated = await prisma.deadLetterJob.update({
    where: { id: job.id },
    data: {
      status: DeadLetterStatus.REPLAYED,
      replayedAt: new Date(),
      replayedById: actorId,
    },
  });

  return updated;
}
