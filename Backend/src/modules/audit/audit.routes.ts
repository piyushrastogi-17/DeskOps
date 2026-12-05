import { Router } from "express";
import { UserRole } from "@prisma/client";
import { authenticate, allowRoles } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";
import { listAuditLogs } from "./audit.controller";

const router = Router();

router.use(authenticate);
router.use(requireTenant);
router.use(allowRoles(UserRole.ORGANIZATION_ADMIN));

router.get("/", listAuditLogs);

export default router;
