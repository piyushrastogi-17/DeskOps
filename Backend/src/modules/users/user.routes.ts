import { Router } from "express";
import { UserRole } from "@prisma/client";
import { authenticate, allowRoles } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";
import { createUser, listUsers } from "./user.controller";

const router = Router();

router.use(authenticate);
router.use(requireTenant);

router.post("/", allowRoles(UserRole.ORGANIZATION_ADMIN), createUser);
router.get(
  "/",
  allowRoles(UserRole.ORGANIZATION_ADMIN, UserRole.SERVICE_DESK),
  listUsers,
);

export default router;
