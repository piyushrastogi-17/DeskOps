import { Router } from "express";
import { UserRole } from "@prisma/client";
import { authenticate, allowRoles } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";
import {
  createResident,
  listResidents,
  getResident,
  updateResident,
} from "./resident.controller";

const router = Router();

router.use(authenticate);
router.use(requireTenant);

router.post(
  "/",
  allowRoles(UserRole.ORGANIZATION_ADMIN, UserRole.SERVICE_DESK),
  createResident,
);
router.get(
  "/",
  allowRoles(UserRole.ORGANIZATION_ADMIN, UserRole.SERVICE_DESK, UserRole.RESIDENT),
  listResidents,
);
router.get(
  "/:residentId",
  allowRoles(UserRole.ORGANIZATION_ADMIN, UserRole.SERVICE_DESK, UserRole.RESIDENT),
  getResident,
);
router.patch(
  "/:residentId",
  allowRoles(UserRole.ORGANIZATION_ADMIN, UserRole.SERVICE_DESK),
  updateResident,
);

export default router;
