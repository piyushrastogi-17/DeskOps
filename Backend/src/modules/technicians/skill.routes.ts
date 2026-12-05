import { Router } from "express";
import { UserRole } from "@prisma/client";
import { authenticate, allowRoles } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";
import { createSkill, listSkills } from "./technician.controller";

const router = Router();

router.use(authenticate);
router.use(requireTenant);

router.post("/", allowRoles(UserRole.ORGANIZATION_ADMIN), createSkill);
router.get(
  "/",
  allowRoles(
    UserRole.ORGANIZATION_ADMIN,
    UserRole.SERVICE_DESK,
    UserRole.TECHNICIAN,
  ),
  listSkills,
);

export default router;
