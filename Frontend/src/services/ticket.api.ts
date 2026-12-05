import { apiFetch } from "./api";

export const TICKET_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;

export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export type TicketStatus =
  | "NEW"
  | "TRIAGED"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "ON_HOLD"
  | "RESOLVED"
  | "CLOSED";

export type Ticket = {
  id: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  assignedToId: string | null;
  /** Missing on API versions that do not return assignee names. */
  assignedTo?: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
};

export type CreateTicketInput = {
  title: string;
  description: string;
  priority: TicketPriority;
};

export async function listTickets() {
  const response = await apiFetch<{ data: Ticket[] }>("/api/v1/tickets");

  return response.data;
}

export async function createTicket(input: CreateTicketInput) {
  const response = await apiFetch<{ data: Ticket }>("/api/v1/tickets", {
    method: "POST",
    body: JSON.stringify(input),
  });

  return response.data;
}
