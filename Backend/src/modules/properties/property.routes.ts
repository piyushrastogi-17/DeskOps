import { Router } from "express";
import { UserRole } from "@prisma/client";
import { authenticate, allowRoles } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";
import {
  createProperty,
  listProperties,
  getProperty,
  updateProperty,
  createPropertyUnit,
  listPropertyUnits,
} from "./property.controller";

const router = Router();

router.use(authenticate);
router.use(requireTenant);

router.post("/", allowRoles(UserRole.ORGANIZATION_ADMIN), createProperty);
router.get("/", listProperties);
router.get("/:propertyId", getProperty);
router.patch("/:propertyId", allowRoles(UserRole.ORGANIZATION_ADMIN), updateProperty);
router.post(
  "/:propertyId/units",
  allowRoles(UserRole.ORGANIZATION_ADMIN),
  createPropertyUnit,
);
router.get("/:propertyId/units", listPropertyUnits);

export default router;
