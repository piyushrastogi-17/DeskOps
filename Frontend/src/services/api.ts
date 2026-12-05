
const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:5000";

let accessToken: string | null = null;
let onSessionExpired: () => void = () => {};
let refreshInFlight: Promise<void> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function setSessionExpiredHandler(handler: () => void) {
  onSessionExpired = handler;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");

  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "include",
    headers,
  });

  const body = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(
      response.status,
      body?.error?.message ?? `Request failed with status ${response.status}`,
    );
  }

  return body as T;
}

function requestNewToken() {
  return request<{ data: { accessToken: string } }>("/api/v1/auth/refresh", {
    method: "POST",
  });
}

export function refreshAccessToken(): Promise<void> {
  refreshInFlight ??= (
    navigator.locks
      ? navigator.locks.request("deskops-refresh", requestNewToken)
      : requestNewToken()
  )
    .then((response) => setAccessToken(response.data.accessToken))
    .finally(() => {
      refreshInFlight = null;
    });

  return refreshInFlight;
}

export async function apiFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const tokenUsed = accessToken;

  try {
    return await request<T>(path, init);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401 || !tokenUsed) {
      throw error;
    }
  }

  try {
    if (accessToken === tokenUsed) {
      await refreshAccessToken();
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      setAccessToken(null);
      onSessionExpired();
    }

    throw error;
  }

  return request<T>(path, init);
}

export type HealthResponse = {
  success: boolean;
  message: string;
};

export type User = {
  id: string;
  name: string;
  email: string;
  role: "ORGANIZATION_ADMIN" | "SERVICE_DESK" | "TECHNICIAN" | "RESIDENT";
  organizationId: string;
};

export type LoginResponse = {
  success: boolean;
  message: string;
  data: {
    accessToken: string;
    user: User;
  };
};

export type Ticket = {
  id: string;
  title: string;
  description: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: string;
  createdAt: string;
  updatedAt: string;
  createdById: string;
  assignedToId: string | null;
};

export type TicketDetail = Ticket & {
  events: Array<{
    id: string;
    eventType: string;
    previousStatus: string | null;
    newStatus: string | null;
    actorId: string;
    createdAt: string;
    reasonCode: string | null;
  }>;
};

export function getHealth() {
  return apiFetch<HealthResponse>("/api/v1/health");
}

export function login(input: {
  organizationId: string;
  email: string;
  password: string;
}) {
  return apiFetch<LoginResponse>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getTickets() {
  return apiFetch<{ success: boolean; data: Ticket[] }>("/api/v1/tickets");
}

export function getTicket(ticketId: string) {
  return apiFetch<{ success: boolean; data: TicketDetail }>(
    `/api/v1/tickets/${ticketId}`,
  );
}

export function createTicket(input: {
  title: string;
  description: string;
  priority: Ticket["priority"];
}) {
  return apiFetch<{ success: boolean; message: string; data: Ticket }>(
    "/api/v1/tickets",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export async function refreshSession() {
  const response = await apiFetch<{
    success: boolean;
    data: { accessToken: string };
  }>("/api/v1/auth/refresh", {
    method: "POST",
  });

  setAccessToken(response.data.accessToken);
  return response.data.accessToken;
}

export function getCurrentUser() {
  return apiFetch<{ success: boolean; data: { user: User } }>(
    "/api/v1/auth/me",
  );
}

export async function logout() {
  try {
    await apiFetch("/api/v1/auth/logout", { method: "POST" });
  } finally {
    setAccessToken(null);
  }
}
