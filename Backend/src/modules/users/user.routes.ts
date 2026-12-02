import { Router } from "express";
import { UserRole } from "@prisma/client";
import { allowRoles, authenticate } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";
import { listUsers } from "./user.controller";

const router = Router();

router.use(authenticate);
router.use(requireTenant);

router.get(
  "/",
  allowRoles(UserRole.SERVICE_DESK, UserRole.ORGANIZATION_ADMIN),
  listUsers,
);

export default router;
