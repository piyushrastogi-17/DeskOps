import type { Server as HttpServer } from "node:http";
import { Server as SocketIOServer, type Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { UserRole } from "@prisma/client";
import prisma from "../config/database";
import { env } from "../config/env";
import { logger } from "../config/logger";
import { registerTicketSocketHandlers, setSocketServer } from "./ticket.socket";

interface AccessTokenPayload {
  sub: string;
  organizationId: string;
  role: UserRole;
}

export interface SocketAuthContext {
  userId: string;
  organizationId: string;
  role: UserRole;
}

export interface AuthenticatedSocket extends Socket {
  data: {
    auth?: SocketAuthContext;
  };
}

function extractToken(socket: Socket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === "string" && authToken.trim()) {
    return authToken.startsWith("Bearer ") ? authToken.slice(7) : authToken;
  }

  const header = socket.handshake.headers?.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice(7);
  }

  return null;
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.CORS_ALLOWED_ORIGINS,
      credentials: true,
    },
    transports: ["websocket", "polling"],
  });

  io.use(async (socket: AuthenticatedSocket, next) => {
    try {
      const token = extractToken(socket);
      if (!token) {
        return next(new Error("Authentication token required."));
      }

      const decoded = jwt.verify(
        token,
        env.JWT_ACCESS_SECRET,
      ) as AccessTokenPayload;

      if (
        !decoded.sub ||
        !decoded.organizationId ||
        !Object.values(UserRole).includes(decoded.role)
      ) {
        return next(new Error("Invalid authentication token."));
      }

      const user = await prisma.user.findFirst({
        where: {
          id: decoded.sub,
          organizationId: decoded.organizationId,
          isActive: true,
        },
        select: { id: true, organizationId: true, role: true },
      });

      if (!user) {
        return next(new Error("User account is unavailable."));
      }

      socket.data.auth = {
        userId: user.id,
        organizationId: user.organizationId,
        role: user.role,
      };

      return next();
    } catch {
      return next(new Error("Invalid or expired authentication token."));
    }
  });

  io.on("connection", (socket: AuthenticatedSocket) => {
    const auth = socket.data.auth;
    if (!auth) {
      socket.disconnect(true);
      return;
    }

    // Only staff and organization admins join the tenant-wide summary room.
    if (
      auth.role === UserRole.ORGANIZATION_ADMIN ||
      auth.role === UserRole.SERVICE_DESK
    ) {
      void socket.join(`org:${auth.organizationId}:staff`);
    }

    void socket.join(`user:${auth.organizationId}:${auth.userId}`);

    registerTicketSocketHandlers(socket, auth);

    socket.on("disconnect", (reason) => {
      logger.debug(
        {
          socketId: socket.id,
          userId: auth.userId,
          organizationId: auth.organizationId,
          reason,
        },
        "Socket client disconnected",
      );
    });
  });

  setSocketServer(io);
  return io;
}
