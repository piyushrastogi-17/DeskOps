
import {
  createTicketSchema,
  reopenTicketSchema,
  updateTicketStatusSchema,
} from "./ticket.validation";
import type { Request, Response, NextFunction } from "express";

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
          message: "Validation failed.",
          details: validation.error.flatten(),
        },
      });
    }

    const { organizationId, userId } = req.auth!;

    const ticket = await ticketService.createTicket(
      organizationId,
      userId,
      validation.data,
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

    const tickets = await ticketService.listTickets(organizationId, {
      userId,
      role,
    });

    return res.status(200).json({
      success: true,
      data: tickets,
    });
  } catch (error) {
    return next(error);
  }
}

/** Maps errors shared by status changes and reopening. Returns null if unknown. */
function transitionErrorStatus(message: string): number | null {
  if (message.startsWith("Invalid status transition:")) return 400;

  switch (message) {
    case "You do not have permission to perform this action.":
      return 403;
    case "Ticket not found.":
      return 404;
    case "Ticket can only be reopened within 7 days of resolution.":
    case "A merged ticket cannot be reopened. Reopen the original ticket.":
    case "Ticket status changed concurrently. Please retry.":
      return 409;
    default:
      return null;
  }
}

function handleTransitionError(
  error: unknown,
  res: Response,
  next: NextFunction,
) {
  const status =
    error instanceof Error ? transitionErrorStatus(error.message) : null;

  if (status === null) {
    return next(error);
  }

  return res.status(status).json({
    success: false,
    error: { message: (error as Error).message },
  });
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
          message: "Validation failed.",
          details: validation.error.flatten(),
        },
      });
    }

    const { organizationId, userId, role } = req.auth!;

    const ticket = await ticketService.transitionTicket(
      organizationId,
      req.params.ticketId as string,
      { userId, role },
      validation.data.status,
    );

    return res.status(200).json({
      success: true,
      message: "Ticket status updated successfully.",
      data: ticket,
    });
  } catch (error) {
    return handleTransitionError(error, res, next);
  }
}

export async function reopenTicket(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const validation = reopenTicketSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(422).json({
        success: false,
        error: {
          message: "A valid reason code is required to reopen a ticket.",
          details: validation.error.flatten(),
        },
      });
    }

    const { organizationId, userId, role } = req.auth!;

    const ticket = await ticketService.reopenTicket(
      organizationId,
      req.params.ticketId as string,
      { userId, role },
      validation.data.reasonCode,
    );

    return res.status(200).json({
      success: true,
      message: "Ticket reopened successfully.",
      data: ticket,
    });
  } catch (error) {
    return handleTransitionError(error, res, next);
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

    const ticket = await ticketService.getTicket(organizationId, ticketId, {
      userId,
      role,
    });

    return res.status(200).json({
      success: true,
      data: ticket,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Ticket not found.") {
      return res.status(404).json({
        success: false,
        error: { message: "Ticket not found." },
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
    const { organizationId, userId } = req.auth!;
    const { technicianId } = req.body;
    const ticketId = req.params.ticketId as string;

    if (typeof technicianId !== "string" || !technicianId.trim()) {
      return res.status(400).json({
        success: false,
        error: {
          message: "A valid technicianId is required.",
        },
      });
    }

    const ticket = await ticketService.assignTicket(
      organizationId,
      ticketId,
      technicianId,
      userId,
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
          error: { message: error.message },
        });
      }

      if (
        error.message ===
        "Ticket is already assigned or is not eligible for assignment."
      ) {
        return res.status(409).json({
          success: false,
          error: { message: error.message },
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
    const { organizationId, userId } = req.auth!;
    const duplicateTicketId = req.params.ticketId as string;
    const { originalTicketId } = req.body;

    if (
      typeof originalTicketId !== "string" ||
      !originalTicketId.trim()
    ) {
      return res.status(400).json({
        success: false,
        error: {
          message: "A valid originalTicketId is required.",
        },
      });
    }

    const ticket = await ticketService.mergeTickets(
      organizationId,
      duplicateTicketId,
      originalTicketId,
      userId,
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
          error: { message: error.message },
        });
      }

      if (error.message === "One or both tickets not found.") {
        return res.status(404).json({
          success: false,
          error: { message: error.message },
        });
      }

      if (
        error.message ===
        "Ticket merge failed due to a concurrent update."
      ) {
        return res.status(409).json({
          success: false,
          error: { message: error.message },
        });
      }
    }

    return next(error);
  }
}
