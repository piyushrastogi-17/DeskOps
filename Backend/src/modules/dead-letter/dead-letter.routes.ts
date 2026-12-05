import { Router } from "express";
import { UserRole } from "@prisma/client";
import { authenticate, allowRoles } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";
import {
  listDeadLetterJobs,
  replayDeadLetterJob,
} from "./dead-letter.controller";

const router = Router();

router.use(authenticate);
router.use(requireTenant);
router.use(allowRoles(UserRole.ORGANIZATION_ADMIN));

router.get("/", listDeadLetterJobs);
router.post("/:jobId/replay", replayDeadLetterJob);

export default router;
