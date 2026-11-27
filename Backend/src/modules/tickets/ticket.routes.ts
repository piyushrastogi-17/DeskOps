
import {
  createTicket,
  getTicket,
  listTickets,
  updateTicketStatus,
  assignTicket,
  mergeTickets,
} from "./ticket.controller";

import { Router } from "express";
import { authenticate } from "../../middlewares/auth.middleware";
import { requireTenant } from "../../middlewares/tenant.middleware";

const router = Router();

router.use(authenticate);
router.use(requireTenant);

router.post("/", createTicket);
router.get("/", listTickets);
router.get("/:ticketId", getTicket);
router.patch("/:ticketId/status", updateTicketStatus);
router.patch("/:ticketId/assign", assignTicket);
router.patch("/:ticketId/merge", mergeTickets);

export default router;
