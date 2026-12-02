const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:5000";

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Kept in memory only, so a script cannot read it from browser storage. After a
// reload the HttpOnly refresh cookie gets a new one.
let accessToken: string | null = null;
let onSessionExpired: () => void = () => {};

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function setSessionExpiredHandler(handler: () => void) {
  onSessionExpired = handler;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...init?.headers,
    },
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

let refreshInFlight: Promise<void> | null = null;

/**
 * Gets a new access token. Each refresh token works once, so parallel requests
 * share one refresh, and a browser lock keeps other tabs from reusing the token.
 */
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

/** Calls the DeskOps API and returns the parsed JSON body, or throws ApiError. */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const tokenUsed = accessToken;

  try {
    return await request<T>(path, init);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401 || !tokenUsed) {
      throw error;
    }
  }

  // The access token expired. Another request may already have replaced it.
  try {
    if (accessToken === tokenUsed) await refreshAccessToken();
  } catch (error) {
    // Only a refused refresh ends the session, not a network failure.
    if (error instanceof ApiError && error.status === 401) {
      setAccessToken(null);
      onSessionExpired();
    }

    throw error;
  }

  return request<T>(path, init);
}

export type HealthResponse = { success: boolean; message: string };

export function getHealth() {
  return apiFetch<HealthResponse>("/api/v1/health");
}
