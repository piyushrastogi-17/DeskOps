const rawApiUrl = (import.meta.env.VITE_API_URL ?? "").trim().replace(/\/+$/, "");

if (import.meta.env.PROD && !rawApiUrl) {
  console.error(
    "VITE_API_URL is not configured for this production build. Set VITE_API_URL in your hosting environment and rebuild.",
  );
}

export const API_URL =
  rawApiUrl || (import.meta.env.PROD ? "" : "http://localhost:5000");

let accessToken: string | null = null;
let onSessionExpired: () => void = () => {};
let refreshInFlight: Promise<void> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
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
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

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

export function getHealth() {
  return apiFetch<HealthResponse>("/api/v1/health");
}
