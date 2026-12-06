import type { Request, Response, NextFunction } from "express";
import { presignAttachmentSchema } from "./attachment.validation";
import * as attachmentService from "./attachment.service";
import {
  getObjectBuffer,
  putObjectBuffer,
  verifyLocalStorageToken,
} from "../../services/storage.service";
import { env } from "../../config/env";
import { AppError } from "../../utils/app-error";
import { recordAuditLog } from "../audit/audit.service";

export async function presignAttachment(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = presignAttachmentSchema.parse(req.body);
    const { organizationId, userId, role } = req.auth!;
    const result = await attachmentService.initiateUpload(
      organizationId,
      req.params.ticketId as string,
      userId,
      role,
      input,
    );
    return res.status(201).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
}

export async function completeAttachment(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId, userId, role } = req.auth!;
    const attachment = await attachmentService.completeUpload(
      organizationId,
      req.params.ticketId as string,
      req.params.attachmentId as string,
      userId,
      role,
    );
    return res.status(200).json({ success: true, data: attachment });
  } catch (error) {
    return next(error);
  }
}

export async function listAttachments(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId, userId, role } = req.auth!;
    const attachments = await attachmentService.listAttachments(
      organizationId,
      req.params.ticketId as string,
      userId,
      role,
    );
    return res.status(200).json({ success: true, data: attachments });
  } catch (error) {
    return next(error);
  }
}

export async function getAttachmentDownload(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId, userId, role } = req.auth!;
    const attachment = await attachmentService.getDownloadUrl(
      organizationId,
      req.params.ticketId as string,
      req.params.attachmentId as string,
      userId,
      role,
    );
    return res.status(200).json({ success: true, data: attachment });
  } catch (error) {
    return next(error);
  }
}

export async function deleteAttachment(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId } = req.tenant!;
    const ticketId = req.params.ticketId as string;
    const attachmentId = req.params.attachmentId as string;
    await attachmentService.deleteAttachment(
      organizationId,
      ticketId,
      attachmentId,
    );
    await recordAuditLog({
      organizationId,
      actorId: req.auth?.userId,
      actorRole: req.auth?.role,
      entity: "Attachment",
      entityId: attachmentId,
      action: "ATTACHMENT_DELETED",
      newValue: { ticketId },
      requestId: req.requestId,
    });
    return res.status(200).json({
      success: true,
      message: "Attachment deleted successfully.",
    });
  } catch (error) {
    return next(error);
  }
}

export async function handleLocalSignedUpload(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const token = typeof req.query.token === "string" ? req.query.token : "";
    const payload = verifyLocalStorageToken(token);
    if (payload.action !== "upload") {
      throw new AppError("Invalid upload token.", 403);
    }

    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw new AppError("File binary payload is required.", 400);
    }

    const maxBytes = payload.maxBytes ?? env.ATTACHMENT_MAX_BYTES;
    if (body.length > maxBytes) {
      throw new AppError("Uploaded file exceeds maximum allowed size.", 413);
    }

    await putObjectBuffer(
      payload.key,
      body,
      payload.contentType || "application/octet-stream",
    );

    return res.status(200).json({
      success: true,
      message: "Upload received.",
      data: { sizeBytes: body.length },
    });
  } catch (error) {
    return next(error);
  }
}

export async function handleLocalSignedDownload(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const token = typeof req.query.token === "string" ? req.query.token : "";
    const payload = verifyLocalStorageToken(token);
    if (payload.action !== "download") {
      throw new AppError("Invalid download token.", 403);
    }

    const buffer = await getObjectBuffer(payload.key);
    if (!buffer) {
      throw new AppError("Stored file not found.", 404);
    }

    res.setHeader(
      "Content-Type",
      payload.contentType || "application/octet-stream",
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, max-age=60");
    return res.status(200).send(buffer);
  } catch (error) {
    return next(error);
  }
}
