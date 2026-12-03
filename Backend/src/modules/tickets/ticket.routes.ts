import { Router } from "express";
import { UserRole } from "@prisma/client";
import {
  authenticate,
  allowRoles,
} from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";
import {
  createTicket,
  getTicket,
  listTickets,
  updateTicketStatus,
  assignTicket,
  mergeTickets,
} from "./ticket.controller";
const router = Router();
router.use(authenticate);
router.use(requireTenant);
router.post(
  "/",
  allowRoles(
    UserRole.ORGANIZATION_ADMIN,
    UserRole.SERVICE_DESK,
    UserRole.RESIDENT,
  ),
  createTicket,
);
router.get("/", listTickets);
router.get("/:ticketId", getTicket);
router.patch(
  "/:ticketId/status",
  allowRoles(
    UserRole.ORGANIZATION_ADMIN,
    UserRole.SERVICE_DESK,
    UserRole.TECHNICIAN,
  ),
  updateTicketStatus,
);
router.patch(
  "/:ticketId/assign",
  allowRoles(
    UserRole.ORGANIZATION_ADMIN,
    UserRole.SERVICE_DESK,
  ),
  assignTicket,
);
router.patch(
  "/:ticketId/merge",
  allowRoles(
    UserRole.ORGANIZATION_ADMIN,
    UserRole.SERVICE_DESK,
  ),
  mergeTickets,
);
export default router;
