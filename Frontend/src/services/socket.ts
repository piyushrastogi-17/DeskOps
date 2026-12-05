import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { io, type Socket } from "socket.io-client";
import { API_URL, getAccessToken } from "./api";

const rawSocketUrl = (import.meta.env.VITE_SOCKET_URL ?? "")
  .trim()
  .replace(/\/+$/, "");
const SOCKET_URL = rawSocketUrl || API_URL;

let sharedSocket: Socket | null = null;
let sharedToken: string | null = null;

export function getRealtimeSocket(): Socket | null {
  const token = getAccessToken();
  if (!token || !SOCKET_URL) {
    disconnectRealtimeSocket();
    return null;
  }

  if (sharedSocket && sharedToken === token) {
    return sharedSocket;
  }

  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
  }

  sharedToken = token;
  sharedSocket = io(SOCKET_URL, {
    transports: ["websocket", "polling"],
    auth: { token },
    withCredentials: true,
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });

  return sharedSocket;
}

export function disconnectRealtimeSocket() {
  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
    sharedToken = null;
  }
}

export function useTicketRealtime(ticketId?: string) {
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(
    () => Boolean(getRealtimeSocket()?.connected),
  );

  useEffect(() => {
    const socket = getRealtimeSocket();
    if (!socket) {
      return;
    }

    const subscribe = () => {
      setConnected(true);
      if (ticketId) {
        socket.emit("ticket:subscribe", { ticketId });
      }
    };

    const handleDisconnect = () => {
      setConnected(false);
    };

    const handleTicketChange = (payload?: { ticketId?: string }) => {
      void queryClient.invalidateQueries({ queryKey: ["tickets"] });
      if (ticketId && (!payload?.ticketId || payload.ticketId === ticketId)) {
        void queryClient.invalidateQueries({ queryKey: ["ticket", ticketId] });
        void queryClient.invalidateQueries({ queryKey: ["comments", ticketId] });
        void queryClient.invalidateQueries({
          queryKey: ["attachments", ticketId],
        });
      }
    };

    if (socket.connected && ticketId) {
      socket.emit("ticket:subscribe", { ticketId });
    }

    socket.on("connect", subscribe);
    socket.on("disconnect", handleDisconnect);
    socket.on("ticket:created", handleTicketChange);
    socket.on("ticket:updated", handleTicketChange);
    socket.on("ticket:status_changed", handleTicketChange);
    socket.on("ticket:assigned", handleTicketChange);
    socket.on("ticket:comment_added", handleTicketChange);
    socket.on("ticket:merged", handleTicketChange);
    socket.on("ticket:attachment_added", handleTicketChange);

    return () => {
      if (ticketId) {
        socket.emit("ticket:unsubscribe", { ticketId });
      }
      socket.off("connect", subscribe);
      socket.off("disconnect", handleDisconnect);
      socket.off("ticket:created", handleTicketChange);
      socket.off("ticket:updated", handleTicketChange);
      socket.off("ticket:status_changed", handleTicketChange);
      socket.off("ticket:assigned", handleTicketChange);
      socket.off("ticket:comment_added", handleTicketChange);
      socket.off("ticket:merged", handleTicketChange);
      socket.off("ticket:attachment_added", handleTicketChange);
    };
  }, [queryClient, ticketId]);

  return { connected };
}
