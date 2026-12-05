import { TicketPriority, TicketStatus } from "@prisma/client";
import type { Request, Response, NextFunction } from "express";
import {
  assignTicketSchema,
  createTicketSchema,
  mergeTicketSchema,
  updateTicketStatusSchema,
} from "./ticket.validation";
import * as ticketService from "./ticket.service";

export async function createTicket(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const validation = createTicketSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Validation failed.",
          details: validation.error.flatten(),
          requestId: req.requestId,
        },
      });
    }

    const { organizationId, userId, role } = req.auth!;
    const ticket = await ticketService.createTicket(
      organizationId,
      userId,
      validation.data,
      { actorRole: role, requestId: req.requestId },
    );

    return res.status(201).json({
      success: true,
      message: "Ticket created successfully.",
      data: ticket,
    });
  } catch (error) {
    return next(error);
  }
}

export async function listTickets(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId, userId, role } = req.auth!;
    const status =
      typeof req.query.status === "string" &&
      Object.values(TicketStatus).includes(req.query.status as TicketStatus)
        ? (req.query.status as TicketStatus)
        : undefined;
    const priority =
      typeof req.query.priority === "string" &&
      Object.values(TicketPriority).includes(req.query.priority as TicketPriority)
        ? (req.query.priority as TicketPriority)
        : undefined;
    const propertyId =
      typeof req.query.propertyId === "string" && req.query.propertyId.trim()
        ? req.query.propertyId.trim()
        : undefined;
    const search =
      typeof req.query.search === "string" && req.query.search.trim()
        ? req.query.search.trim()
        : undefined;
    const cursor =
      typeof req.query.cursor === "string" && req.query.cursor.trim()
        ? req.query.cursor.trim()
        : undefined;
    const rawLimit =
      typeof req.query.limit === "string"
        ? Number.parseInt(req.query.limit, 10)
        : undefined;
    const limit =
      rawLimit && Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(rawLimit, 100)
        : undefined;

    const result = await ticketService.listTicketsPaginated(
      organizationId,
      userId,
      role,
      { status, priority, propertyId, search, cursor, limit },
    );

    return res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination,
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateTicketStatus(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const validation = updateTicketStatusSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Validation failed.",
          details: validation.error.flatten(),
          requestId: req.requestId,
        },
      });
    }

    const { organizationId, userId, role } = req.auth!;
    const ticket = await ticketService.transitionTicket(
      organizationId,
      req.params.ticketId as string,
      userId,
      role,
      validation.data.status,
      validation.data.reasonCode,
      req.requestId,
    );

    return res.status(200).json({
      success: true,
      message: "Ticket status updated successfully.",
      data: ticket,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (
        error.message.startsWith("Invalid status transition:") ||
        error.message ===
          "Ticket can only be reopened within 7 days of resolution." ||
        error.message ===
          "A valid reason code is required to reopen a ticket."
      ) {
        return res.status(400).json({
          success: false,
          error: {
            code: "INVALID_TRANSITION",
            message: error.message,
            requestId: req.requestId,
          },
        });
      }

      if (error.message === "Ticket not found.") {
        return res.status(404).json({
          success: false,
          error: {
            code: "NOT_FOUND",
            message: error.message,
            requestId: req.requestId,
          },
        });
      }

      if (
        error.message ===
        "Ticket status changed concurrently. Please retry."
      ) {
        return res.status(409).json({
          success: false,
          error: {
            code: "CONFLICT",
            message: error.message,
            requestId: req.requestId,
          },
        });
      }
    }

    return next(error);
  }
}

export async function getTicket(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { organizationId, userId, role } = req.auth!;
    const ticketId = req.params.ticketId as string;
    const ticket = await ticketService.getTicket(
      organizationId,
      ticketId,
      userId,
      role,
    );

    return res.status(200).json({
      success: true,
      data: ticket,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Ticket not found.") {
      return res.status(404).json({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Ticket not found.",
          requestId: req.requestId,
        },
      });
    }

    return next(error);
  }
}

export async function assignTicket(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = assignTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "A valid technicianId is required.",
          requestId: req.requestId,
        },
      });
    }

    const { organizationId, userId, role } = req.auth!;
    const ticketId = req.params.ticketId as string;

    const ticket = await ticketService.assignTicket(
      organizationId,
      ticketId,
      parsed.data.technicianId,
      userId,
      { actorRole: role, requestId: req.requestId },
    );

    return res.status(200).json({
      success: true,
      message: "Ticket assigned successfully.",
      data: ticket,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "Technician not found.") {
        return res.status(404).json({
          success: false,
          error: {
            code: "NOT_FOUND",
            message: error.message,
            requestId: req.requestId,
          },
        });
      }

      if (
        error.message ===
        "Ticket is already assigned or is not eligible for assignment."
      ) {
        return res.status(409).json({
          success: false,
          error: {
            code: "CONFLICT",
            message: error.message,
            requestId: req.requestId,
          },
        });
      }
    }

    return next(error);
  }
}

export async function mergeTickets(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = mergeTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "A valid originalTicketId is required.",
          requestId: req.requestId,
        },
      });
    }

    const { organizationId, userId, role } = req.auth!;
    const duplicateTicketId = req.params.ticketId as string;

    const ticket = await ticketService.mergeTickets(
      organizationId,
      duplicateTicketId,
      parsed.data.originalTicketId,
      userId,
      { actorRole: role, requestId: req.requestId },
    );

    return res.status(200).json({
      success: true,
      message: "Duplicate ticket merged successfully.",
      data: ticket,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (
        error.message === "A ticket cannot be merged into itself." ||
        error.message === "This duplicate ticket has already been merged." ||
        error.message === "Cannot merge into an already merged ticket."
      ) {
        return res.status(400).json({
          success: false,
          error: {
            code: "INVALID_MERGE",
            message: error.message,
            requestId: req.requestId,
          },
        });
      }

      if (error.message === "One or both tickets not found.") {
        return res.status(404).json({
          success: false,
          error: {
            code: "NOT_FOUND",
            message: error.message,
            requestId: req.requestId,
          },
        });
      }

      if (
        error.message ===
        "Ticket merge failed due to a concurrent update."
      ) {
        return res.status(409).json({
          success: false,
          error: {
            code: "CONFLICT",
            message: error.message,
            requestId: req.requestId,
          },
        });
      }
    }

    return next(error);
  }
}
