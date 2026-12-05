import { Router } from "express";
import { UserRole } from "@prisma/client";
import { authenticate, allowRoles } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";
import {
  createUnit,
  listUnits,
  getUnit,
  updateUnit,
} from "./unit.controller";

const router = Router();

router.use(authenticate);
router.use(requireTenant);

router.post("/", allowRoles(UserRole.ORGANIZATION_ADMIN), createUnit);
router.get("/", listUnits);
router.get("/:unitId", getUnit);
router.patch("/:unitId", allowRoles(UserRole.ORGANIZATION_ADMIN), updateUnit);

export default router;
