import { Router } from "express";
import { createComment, getComments } from "./comment.controller";
import { authenticate } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";

const router = Router();

router.use(authenticate);
router.use(requireTenant);

router.post("/:ticketId", createComment);
router.get("/:ticketId", getComments);

export default router;