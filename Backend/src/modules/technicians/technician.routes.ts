import { Router } from "express";
import { UserRole } from "@prisma/client";
import { authenticate, allowRoles } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";
import {
  createTechnician,
  listTechnicians,
  getTechnician,
  setTechnicianSkills,
  addTechnicianSkill,
  removeTechnicianSkill,
  setTechnicianProperties,
  addTechnicianProperty,
  removeTechnicianProperty,
} from "./technician.controller";

const router = Router();

router.use(authenticate);
router.use(requireTenant);

router.post("/", allowRoles(UserRole.ORGANIZATION_ADMIN), createTechnician);
router.get(
  "/",
  allowRoles(UserRole.ORGANIZATION_ADMIN, UserRole.SERVICE_DESK),
  listTechnicians,
);
router.get(
  "/:technicianId",
  allowRoles(
    UserRole.ORGANIZATION_ADMIN,
    UserRole.SERVICE_DESK,
    UserRole.TECHNICIAN,
  ),
  getTechnician,
);

router.put(
  "/:technicianId/skills",
  allowRoles(UserRole.ORGANIZATION_ADMIN),
  setTechnicianSkills,
);
router.post(
  "/:technicianId/skills",
  allowRoles(UserRole.ORGANIZATION_ADMIN),
  addTechnicianSkill,
);
router.delete(
  "/:technicianId/skills/:skillId",
  allowRoles(UserRole.ORGANIZATION_ADMIN),
  removeTechnicianSkill,
);

router.put(
  "/:technicianId/properties",
  allowRoles(UserRole.ORGANIZATION_ADMIN),
  setTechnicianProperties,
);
router.post(
  "/:technicianId/properties",
  allowRoles(UserRole.ORGANIZATION_ADMIN),
  addTechnicianProperty,
);
router.delete(
  "/:technicianId/properties/:propertyId",
  allowRoles(UserRole.ORGANIZATION_ADMIN),
  removeTechnicianProperty,
);

export default router;
