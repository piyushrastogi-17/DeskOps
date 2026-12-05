import { Router } from "express";
import { createComment, getComments } from "./comment.controller";
import { authenticate } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";
import { idempotencyMiddleware } from "../../middlewares/idempotency.middleware";

const router = Router();

router.use(authenticate);
router.use(requireTenant);

router.post("/:ticketId", idempotencyMiddleware, createComment);
router.get("/:ticketId", getComments);

export default router;
