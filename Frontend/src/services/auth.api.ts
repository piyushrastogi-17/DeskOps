import { apiFetch } from "./api";

export type UserRole =
  | "ORGANIZATION_ADMIN"
  | "SERVICE_DESK"
  | "TECHNICIAN"
  | "RESIDENT";

export type User = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organizationId: string;
};

export type LoginInput = {
  organizationId: string;
  email: string;
  password: string;
};

export async function login(input: LoginInput) {
  const response = await apiFetch<{ data: { accessToken: string; user: User } }>(
    "/api/v1/auth/login",
    { method: "POST", body: JSON.stringify(input) },
  );

  return response.data;
}

export async function getMe() {
  const response = await apiFetch<{ data: { user: User } }>("/api/v1/auth/me");

  return response.data.user;
}

export function logout() {
  return apiFetch("/api/v1/auth/logout", { method: "POST" });
}
