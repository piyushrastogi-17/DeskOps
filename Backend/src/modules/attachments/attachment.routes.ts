import express, { Router } from "express";
import { UserRole } from "@prisma/client";
import { authenticate, allowRoles } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";
import { env } from "../../config/env";
import {
  presignAttachment,
  completeAttachment,
  listAttachments,
  getAttachmentDownload,
  deleteAttachment,
  handleLocalSignedUpload,
  handleLocalSignedDownload,
} from "./attachment.controller";

export const ticketAttachmentRouter = Router({ mergeParams: true });

ticketAttachmentRouter.use(authenticate);
ticketAttachmentRouter.use(requireTenant);

ticketAttachmentRouter.post("/presign", presignAttachment);
ticketAttachmentRouter.post("/:attachmentId/complete", completeAttachment);
ticketAttachmentRouter.get("/", listAttachments);
ticketAttachmentRouter.get("/:attachmentId/download", getAttachmentDownload);
ticketAttachmentRouter.delete(
  "/:attachmentId",
  allowRoles(UserRole.ORGANIZATION_ADMIN),
  deleteAttachment,
);

export const localStorageRouter = Router();

localStorageRouter.put(
  "/upload",
  express.raw({
    type: "*/*",
    limit: env.ATTACHMENT_MAX_BYTES + 1024 * 1024,
  }),
  handleLocalSignedUpload,
);
localStorageRouter.get("/download", handleLocalSignedDownload);
