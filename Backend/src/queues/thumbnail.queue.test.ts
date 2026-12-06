import { describe, it, expect, vi, beforeEach } from "vitest";
import { AttachmentStatus, DeadLetterStatus } from "@prisma/client";

vi.mock("../config/database", () => ({
  default: {
    deadLetterJob: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    attachment: {
      updateMany: vi.fn(),
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("../config/redis", () => ({
  isRedisConfigured: vi.fn(() => false),
  createRedisConnection: vi.fn(),
}));

import prisma from "../config/database";
import { enqueueThumbnailJob, THUMBNAIL_QUEUE_NAME } from "./thumbnail.queue";
import { replayDeadLetterJob } from "../modules/dead-letter/dead-letter.service";

describe("NFR-06 Dead-letter queue replay & jobId generation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses a distinct replay jobId when isReplay is true so BullMQ does not ignore replayed failed jobs", async () => {
    vi.mocked(prisma.attachment.findFirst).mockResolvedValue({
      id: "att-1",
      organizationId: "org-1",
      ticketId: "tkt-1",
      thumbnailKey: "tenants/org-1/tickets/tkt-1/thumbnails/att-1.webp",
      status: AttachmentStatus.READY,
    } as never);

    const first = await enqueueThumbnailJob({
      organizationId: "org-1",
      ticketId: "tkt-1",
      attachmentId: "att-1",
      storageKey: "tenants/org-1/tickets/tkt-1/att-1.png",
    });

    const replay = await enqueueThumbnailJob(
      {
        organizationId: "org-1",
        ticketId: "tkt-1",
        attachmentId: "att-1",
        storageKey: "tenants/org-1/tickets/tkt-1/att-1.png",
      },
      { isReplay: true },
    );

    expect(first.jobId).toBe("thumb-org-1-att-1");
    expect(replay.jobId).toMatch(/^thumb-org-1-att-1-replay-\d+$/);
    expect(replay.jobId).not.toBe(first.jobId);
  });

  it("resets attachment status to PROCESSING before re-enqueuing on dead-letter replay", async () => {
    vi.mocked(prisma.deadLetterJob.findFirst).mockResolvedValue({
      id: "dlq-1",
      organizationId: "org-1",
      queueName: THUMBNAIL_QUEUE_NAME,
      jobId: "thumb-org-1-att-2",
      jobName: "generate-thumbnail",
      payload: {
        organizationId: "org-1",
        ticketId: "tkt-2",
        attachmentId: "att-2",
        storageKey: "tenants/org-1/tickets/tkt-2/att-2.png",
      },
      errorMessage: "Simulated crash",
      attemptsMade: 5,
      status: DeadLetterStatus.FAILED,
    } as never);

    vi.mocked(prisma.attachment.updateMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.attachment.findFirst).mockResolvedValue({
      id: "att-2",
      organizationId: "org-1",
      ticketId: "tkt-2",
      thumbnailKey: "tenants/org-1/tickets/tkt-2/thumbnails/att-2.webp",
      status: AttachmentStatus.READY,
    } as never);
    vi.mocked(prisma.deadLetterJob.update).mockResolvedValue({
      id: "dlq-1",
      status: DeadLetterStatus.REPLAYED,
    } as never);

    const result = await replayDeadLetterJob("org-1", "dlq-1", "admin-1");

    expect(prisma.attachment.updateMany).toHaveBeenCalledWith({
      where: {
        id: "att-2",
        organizationId: "org-1",
      },
      data: {
        status: AttachmentStatus.PROCESSING,
        failureReason: null,
      },
    });
    expect(result.status).toBe(DeadLetterStatus.REPLAYED);
  });
});
