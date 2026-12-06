import crypto from "node:crypto";
import { AttachmentStatus, UserRole } from "@prisma/client";
import { env } from "../../config/env";
import { AppError } from "../../utils/app-error";
import {
  detectFileSignature,
  extensionForMimeType,
  isImageMimeType,
  sanitizeFileName,
} from "../../utils/file-signature";
import {
  deleteObject,
  getObjectBuffer,
  getPresignedDownloadUrl,
  getPresignedUploadUrl,
} from "../../services/storage.service";
import { enqueueThumbnailJob } from "../../queues/thumbnail.queue";
import { emitTicketEvent } from "../../sockets/ticket.socket";
import * as attachmentRepository from "./attachment.repository";
import type { PresignAttachmentInput } from "./attachment.validation";

export async function initiateUpload(
  organizationId: string,
  ticketId: string,
  userId: string,
  role: UserRole,
  input: PresignAttachmentInput,
) {
  const ticket = await attachmentRepository.findAccessibleTicket(
    organizationId,
    ticketId,
    userId,
    role,
  );
  if (!ticket) {
    throw new AppError("Ticket not found.", 404);
  }
  if (ticket.mergedIntoId) {
    throw new AppError("Cannot attach files to a merged ticket.", 400);
  }

  const attachmentId = crypto.randomUUID();
  const safeName = sanitizeFileName(input.fileName);
  const ext = extensionForMimeType(input.contentType);
  const storageKey = `tenants/${organizationId}/tickets/${ticketId}/${attachmentId}${ext}`;

  const attachment = await attachmentRepository.createAttachmentRecord({
    id: attachmentId,
    organizationId,
    ticketId,
    uploadedById: userId,
    originalFileName: safeName,
    storageKey,
    contentType: input.contentType,
    sizeBytes: input.sizeBytes,
  });

  const presigned = await getPresignedUploadUrl({
    key: storageKey,
    contentType: input.contentType,
    sizeBytes: input.sizeBytes,
  });

  return {
    attachment,
    uploadUrl: presigned.url,
    method: "PUT" as const,
    expiresInSeconds: presigned.expiresInSeconds,
    maxBytes: env.ATTACHMENT_MAX_BYTES,
  };
}

export async function completeUpload(
  organizationId: string,
  ticketId: string,
  attachmentId: string,
  userId: string,
  role: UserRole,
) {
  const ticket = await attachmentRepository.findAccessibleTicket(
    organizationId,
    ticketId,
    userId,
    role,
  );
  if (!ticket) {
    throw new AppError("Ticket not found.", 404);
  }

  const attachment = await attachmentRepository.findAttachmentById(
    organizationId,
    ticketId,
    attachmentId,
  );
  if (!attachment) {
    throw new AppError("Attachment not found.", 404);
  }

  if (attachment.status === AttachmentStatus.READY) {
    return attachment;
  }

  const fileBuffer = await getObjectBuffer(attachment.storageKey);
  if (!fileBuffer || fileBuffer.length === 0) {
    throw new AppError(
      "Uploaded file not found in storage. Complete the upload to the presigned URL first.",
      400,
    );
  }

  if (fileBuffer.length > env.ATTACHMENT_MAX_BYTES) {
    await deleteObject(attachment.storageKey);
    await attachmentRepository.updateAttachmentMetadata(
      organizationId,
      attachmentId,
      {
        status: AttachmentStatus.FAILED,
        failureReason: "Uploaded file exceeds maximum allowed size.",
      },
    );
    throw new AppError(
      `File exceeds the maximum allowed size of ${env.ATTACHMENT_MAX_BYTES} bytes.`,
      413,
    );
  }

  // Server-side magic-byte inspection (never trust client MIME type or filename)
  const detectedMime = detectFileSignature(fileBuffer);
  if (!detectedMime) {
    await deleteObject(attachment.storageKey);
    await attachmentRepository.updateAttachmentMetadata(
      organizationId,
      attachmentId,
      {
        status: AttachmentStatus.FAILED,
        failureReason:
          "Unsupported or spoofed file type detected during server-side inspection.",
      },
    );
    throw new AppError(
      "Invalid file content. Only valid PNG, JPEG, WEBP, GIF images and PDF files are allowed.",
      400,
    );
  }

  const isImage = isImageMimeType(detectedMime);

  await attachmentRepository.updateAttachmentMetadata(
    organizationId,
    attachmentId,
    {
      contentType: detectedMime,
      sizeBytes: fileBuffer.length,
      status: isImage ? AttachmentStatus.PROCESSING : AttachmentStatus.READY,
      failureReason: null,
    },
  );

  if (isImage) {
    await enqueueThumbnailJob({
      organizationId,
      ticketId,
      attachmentId,
      storageKey: attachment.storageKey,
    });
  }

  const updated = await attachmentRepository.findAttachmentById(
    organizationId,
    ticketId,
    attachmentId,
  );

  emitTicketEvent({
    organizationId,
    ticketId,
    event: "ticket:attachment_added",
    payload: {
      attachmentId,
      contentType: detectedMime,
      status: updated?.status ?? AttachmentStatus.READY,
    },
  });

  return enrichAttachmentWithUrls(updated!);
}

async function enrichAttachmentWithUrls<
  T extends { storageKey: string; thumbnailKey: string | null; contentType: string },
>(attachment: T) {
  const download = await getPresignedDownloadUrl({
    key: attachment.storageKey,
    contentType: attachment.contentType,
  });

  const thumbnail = attachment.thumbnailKey
    ? await getPresignedDownloadUrl({
        key: attachment.thumbnailKey,
        contentType: "image/webp",
      })
    : null;

  return {
    ...attachment,
    downloadUrl: download.url,
    thumbnailUrl: thumbnail?.url ?? null,
    urlExpiresInSeconds: download.expiresInSeconds,
  };
}

export async function listAttachments(
  organizationId: string,
  ticketId: string,
  userId: string,
  role: UserRole,
) {
  const ticket = await attachmentRepository.findAccessibleTicket(
    organizationId,
    ticketId,
    userId,
    role,
  );
  if (!ticket) {
    throw new AppError("Ticket not found.", 404);
  }

  const attachments = await attachmentRepository.listTicketAttachments(
    organizationId,
    ticketId,
  );

  return Promise.all(attachments.map((att) => enrichAttachmentWithUrls(att)));
}

export async function getDownloadUrl(
  organizationId: string,
  ticketId: string,
  attachmentId: string,
  userId: string,
  role: UserRole,
) {
  const ticket = await attachmentRepository.findAccessibleTicket(
    organizationId,
    ticketId,
    userId,
    role,
  );
  if (!ticket) {
    throw new AppError("Ticket not found.", 404);
  }

  const attachment = await attachmentRepository.findAttachmentById(
    organizationId,
    ticketId,
    attachmentId,
  );
  if (!attachment) {
    throw new AppError("Attachment not found.", 404);
  }

  return enrichAttachmentWithUrls(attachment);
}

export async function deleteAttachment(
  organizationId: string,
  ticketId: string,
  attachmentId: string,
) {
  const attachment = await attachmentRepository.findAttachmentById(
    organizationId,
    ticketId,
    attachmentId,
  );
  if (!attachment) {
    throw new AppError("Attachment not found.", 404);
  }

  await deleteObject(attachment.storageKey);
  if (attachment.thumbnailKey) {
    await deleteObject(attachment.thumbnailKey);
  }

  await attachmentRepository.deleteAttachmentRecord(
    organizationId,
    ticketId,
    attachmentId,
  );
}
