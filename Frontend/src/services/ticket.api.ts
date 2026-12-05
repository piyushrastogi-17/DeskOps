import { apiFetch } from "./api";

export const TICKET_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;

export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const REOPEN_REASON_CODES = [
  "ISSUE_NOT_FIXED",
  "ISSUE_RECURRED",
  "INCORRECT_RESOLUTION",
  "OTHER",
] as const;

export type ReopenReasonCode = (typeof REOPEN_REASON_CODES)[number];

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
  propertyId?: string | null;
  unitId?: string | null;
  property?: { id: string; name: string; address: string } | null;
  unit?: { id: string; label: string; floor: number | null } | null;
  createdById?: string | null;
  createdBy?: { id: string; name: string; email: string } | null;
  assignedToId: string | null;
  assignedTo?: { id: string; name: string; email?: string } | null;
  mergedIntoId?: string | null;
  replyToken?: string | null;
  resolvedAt?: string | null;
  reopenUntil?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TicketEvent = {
  id: string;
  eventType: string;
  previousStatus: TicketStatus | null;
  newStatus: TicketStatus | null;
  actorId: string;
  actor?: { id: string; name: string; role: string } | null;
  reasonCode: string | null;
  createdAt: string;
};

export type TicketDetail = Ticket & {
  events: TicketEvent[];
};

export type TicketComment = {
  id: string;
  ticketId: string;
  authorId: string;
  author?: { id: string; name: string; role: string } | null;
  content: string;
  isInternal: boolean;
  createdAt: string;
  updatedAt: string;
};

export type TicketAttachment = {
  id: string;
  ticketId: string;
  originalFileName: string;
  contentType: string;
  sizeBytes: number;
  status: "PENDING" | "UPLOADED" | "PROCESSING" | "READY" | "FAILED";
  failureReason?: string | null;
  downloadUrl: string;
  thumbnailUrl: string | null;
  createdAt: string;
  uploadedBy?: { id: string; name: string; email: string; role: string };
};

export type CreateTicketInput = {
  title: string;
  description: string;
  priority: TicketPriority;
  propertyId?: string;
  unitId?: string;
};

export type TicketListFilters = {
  status?: TicketStatus | "";
  priority?: TicketPriority | "";
  propertyId?: string;
  search?: string;
  cursor?: string;
  limit?: number;
};

export type TicketListPageResult = {
  items: Ticket[];
  pagination: {
    limit: number;
    hasMore: boolean;
    nextCursor: string | null;
  };
};

export async function listTickets(filters?: TicketListFilters) {
  const params = new URLSearchParams();
  if (filters?.status) params.set("status", filters.status);
  if (filters?.priority) params.set("priority", filters.priority);
  if (filters?.propertyId) params.set("propertyId", filters.propertyId);
  if (filters?.search) params.set("search", filters.search);
  if (filters?.cursor) params.set("cursor", filters.cursor);
  if (filters?.limit) params.set("limit", String(filters.limit));

  const qs = params.toString();
  const response = await apiFetch<{
    data: Ticket[];
    pagination?: TicketListPageResult["pagination"];
  }>(`/api/v1/tickets${qs ? `?${qs}` : ""}`);

  return {
    items: response.data,
    pagination: response.pagination ?? {
      limit: response.data.length,
      hasMore: false,
      nextCursor: null,
    },
  };
}

export async function getTicket(ticketId: string) {
  const response = await apiFetch<{ data: TicketDetail }>(
    `/api/v1/tickets/${ticketId}`,
  );
  return response.data;
}

export async function createTicket(
  input: CreateTicketInput,
  idempotencyKey?: string,
) {
  const payload: Record<string, unknown> = {
    title: input.title,
    description: input.description,
    priority: input.priority,
  };
  if (input.propertyId) payload.propertyId = input.propertyId;
  if (input.unitId) payload.unitId = input.unitId;

  const response = await apiFetch<{ data: Ticket }>("/api/v1/tickets", {
    method: "POST",
    headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    body: JSON.stringify(payload),
  });

  return response.data;
}

export async function updateTicketStatus(
  ticketId: string,
  status: TicketStatus,
  reasonCode?: ReopenReasonCode,
) {
  const response = await apiFetch<{ data: Ticket }>(
    `/api/v1/tickets/${ticketId}/status`,
    {
      method: "PATCH",
      body: JSON.stringify(reasonCode ? { status, reasonCode } : { status }),
    },
  );
  return response.data;
}

export async function assignTicket(ticketId: string, technicianId: string) {
  const response = await apiFetch<{ data: Ticket }>(
    `/api/v1/tickets/${ticketId}/assign`,
    {
      method: "PATCH",
      body: JSON.stringify({ technicianId }),
    },
  );
  return response.data;
}

export async function mergeTicket(
  duplicateTicketId: string,
  originalTicketId: string,
) {
  const response = await apiFetch<{ data: Ticket }>(
    `/api/v1/tickets/${duplicateTicketId}/merge`,
    {
      method: "PATCH",
      body: JSON.stringify({ originalTicketId }),
    },
  );
  return response.data;
}

export async function listComments(ticketId: string) {
  const response = await apiFetch<{ data: TicketComment[] }>(
    `/api/v1/comments/${ticketId}`,
  );
  return response.data;
}

export async function createComment(
  ticketId: string,
  input: { content: string; isInternal: boolean },
) {
  const response = await apiFetch<{ data: TicketComment }>(
    `/api/v1/comments/${ticketId}`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return response.data;
}

export async function listAttachments(ticketId: string) {
  const response = await apiFetch<{ data: TicketAttachment[] }>(
    `/api/v1/tickets/${ticketId}/attachments`,
  );
  return response.data;
}

export async function uploadAttachment(ticketId: string, file: File) {
  const presign = await apiFetch<{
    data: {
      attachment: { id: string };
      uploadUrl: string;
    };
  }>(`/api/v1/tickets/${ticketId}/attachments/presign`, {
    method: "POST",
    body: JSON.stringify({
      fileName: file.name,
      contentType: file.type || "application/octet-stream",
      sizeBytes: file.size,
    }),
  });

  const putResponse = await fetch(presign.data.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });

  if (!putResponse.ok) {
    throw new Error("Failed to upload file bytes to storage.");
  }

  const complete = await apiFetch<{ data: TicketAttachment }>(
    `/api/v1/tickets/${ticketId}/attachments/${presign.data.attachment.id}/complete`,
    { method: "POST" },
  );

  return complete.data;
}

export async function deleteAttachment(ticketId: string, attachmentId: string) {
  await apiFetch(`/api/v1/tickets/${ticketId}/attachments/${attachmentId}`, {
    method: "DELETE",
  });
}
