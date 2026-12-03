
import {
  createTicket,
  getTicket,
  listTickets,
  updateTicketStatus,
  assignTicket,
  mergeTickets,
  reopenTicket,
} from "./ticket.controller";

import { Router } from "express";
import { UserRole } from "@prisma/client";
import { allowRoles, authenticate } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";

const router = Router();

router.use(authenticate);
router.use(requireTenant);

// Roles that may act on any ticket in their organisation (design doc 4.2).
const staff = allowRoles(UserRole.SERVICE_DESK, UserRole.ORGANIZATION_ADMIN);

router.post(
  "/",
  allowRoles(
    UserRole.RESIDENT,
    UserRole.SERVICE_DESK,
    UserRole.ORGANIZATION_ADMIN,
  ),
  createTicket,
);
router.get("/", listTickets);
router.get("/:ticketId", getTicket);
router.patch("/:ticketId/status", updateTicketStatus);
// The service checks the role and ticket for status changes and reopening.
router.patch("/:ticketId/reopen", reopenTicket);
router.patch("/:ticketId/assign", staff, assignTicket);
router.patch("/:ticketId/merge", staff, mergeTickets);

export default router;
