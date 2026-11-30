const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:5000";

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Calls the DeskOps API and returns the parsed JSON body, or throws ApiError. */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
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

export type HealthResponse = { success: boolean; message: string };

export function getHealth() {
  return apiFetch<HealthResponse>("/api/v1/health");
}
