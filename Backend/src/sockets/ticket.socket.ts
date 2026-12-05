import type { Server as SocketIOServer, Socket } from "socket.io";
import { Prisma, UserRole } from "@prisma/client";
import prisma from "../config/database";
import type { SocketAuthContext } from "./socket";

let ioInstance: SocketIOServer | null = null;

export function setSocketServer(io: SocketIOServer | null) {
  ioInstance = io;
}

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}

export function ticketPublicRoom(organizationId: string, ticketId: string): string {
  return `ticket:${organizationId}:${ticketId}:public`;
}

export function ticketStaffRoom(organizationId: string, ticketId: string): string {
  return `ticket:${organizationId}:${ticketId}:staff`;
}

export function orgStaffRoom(organizationId: string): string {
  return `org:${organizationId}:staff`;
}

async function canAccessTicket(
  auth: SocketAuthContext,
  ticketId: string,
): Promise<boolean> {
  if (!ticketId || typeof ticketId !== "string") {
    return false;
  }

  const where: Prisma.TicketWhereInput = {
    id: ticketId,
    organizationId: auth.organizationId,
  };

  if (auth.role === UserRole.TECHNICIAN) {
    where.assignedToId = auth.userId;
  } else if (auth.role === UserRole.RESIDENT) {
    where.createdById = auth.userId;
  }

  const ticket = await prisma.ticket.findFirst({
    where,
    select: { id: true },
  });

  return Boolean(ticket);
}

export function registerTicketSocketHandlers(
  socket: Socket,
  auth: SocketAuthContext,
) {
  socket.on(
    "ticket:subscribe",
    async (
      payload: { ticketId?: string } | string,
      ack?: (response: { ok: boolean; error?: string }) => void,
    ) => {
      const ticketId =
        typeof payload === "string" ? payload : payload?.ticketId ?? "";

      const allowed = await canAccessTicket(auth, ticketId);
      if (!allowed) {
        ack?.({ ok: false, error: "Ticket not found." });
        return;
      }

      await socket.join(ticketPublicRoom(auth.organizationId, ticketId));
      if (auth.role !== UserRole.RESIDENT) {
        await socket.join(ticketStaffRoom(auth.organizationId, ticketId));
      }

      ack?.({ ok: true });
    },
  );

  socket.on(
    "ticket:unsubscribe",
    async (
      payload: { ticketId?: string } | string,
      ack?: (response: { ok: boolean }) => void,
    ) => {
      const ticketId =
        typeof payload === "string" ? payload : payload?.ticketId ?? "";
      if (ticketId) {
        await socket.leave(ticketPublicRoom(auth.organizationId, ticketId));
        await socket.leave(ticketStaffRoom(auth.organizationId, ticketId));
      }
      ack?.({ ok: true });
    },
  );
}

export function emitTicketEvent(params: {
  organizationId: string;
  ticketId: string;
  event:
    | "ticket:created"
    | "ticket:status_changed"
    | "ticket:assigned"
    | "ticket:comment_added"
    | "ticket:merged"
    | "ticket:attachment_added";
  payload: Record<string, unknown>;
  internalOnly?: boolean;
}) {
  if (!ioInstance) return;

  const { organizationId, ticketId, event, payload, internalOnly } = params;
  const eventPayload = {
    ...payload,
    ticketId,
    organizationId,
    emittedAt: new Date().toISOString(),
  };

  if (internalOnly) {
    ioInstance
      .to(ticketStaffRoom(organizationId, ticketId))
      .to(orgStaffRoom(organizationId))
      .emit(event, eventPayload);
    return;
  }

  ioInstance
    .to(ticketPublicRoom(organizationId, ticketId))
    .to(orgStaffRoom(organizationId))
    .emit(event, eventPayload);

  ioInstance.to(orgStaffRoom(organizationId)).emit("ticket:updated", {
    ticketId,
    organizationId,
    event,
    emittedAt: eventPayload.emittedAt,
  });
}
