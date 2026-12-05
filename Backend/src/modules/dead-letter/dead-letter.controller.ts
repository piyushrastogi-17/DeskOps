import type { Request, Response, NextFunction } from "express";
import { DeadLetterStatus } from "@prisma/client";
import * as deadLetterService from "./dead-letter.service";
import { recordAuditLog } from "../audit/audit.service";

export async function listDeadLetterJobs(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId } = req.tenant!;
    const status =
      typeof req.query.status === "string" &&
      Object.values(DeadLetterStatus).includes(
        req.query.status as DeadLetterStatus,
      )
        ? (req.query.status as DeadLetterStatus)
        : undefined;
    const jobs = await deadLetterService.listDeadLetterJobs(
      organizationId,
      status,
    );
    return res.status(200).json({ success: true, data: jobs });
  } catch (error) {
    return next(error);
  }
}

export async function replayDeadLetterJob(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId, userId, role } = req.auth!;
    const job = await deadLetterService.replayDeadLetterJob(
      organizationId,
      req.params.jobId as string,
      userId,
    );
    await recordAuditLog({
      organizationId,
      actorId: userId,
      actorRole: role,
      entity: "DeadLetterJob",
      entityId: job.id,
      action: "DEAD_LETTER_REPLAYED",
      newValue: { queueName: job.queueName, jobId: job.jobId },
      requestId: req.requestId,
    });
    return res.status(200).json({
      success: true,
      message: "Dead-letter job replayed.",
      data: job,
    });
  } catch (error) {
    return next(error);
  }
}
