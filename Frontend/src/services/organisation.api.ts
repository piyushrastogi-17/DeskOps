import { apiFetch } from "./api";
import type { UserRole } from "./auth.api";

export type Property = {
  id: string;
  name: string;
  address: string;
  isActive: boolean;
  _count?: {
    units: number;
    technicianProperties: number;
    tickets: number;
  };
};

export type Unit = {
  id: string;
  propertyId: string;
  label: string;
  floor: number | null;
  isActive: boolean;
  property?: { id: string; name: string; address?: string };
  _count?: { residents: number; tickets: number };
};

export type Resident = {
  id: string;
  unitId: string;
  userId: string | null;
  name: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  unit?: {
    id: string;
    label: string;
    property?: { id: string; name: string };
  };
};

export type Skill = {
  id: string;
  name: string;
};

export type TechnicianProfile = {
  id: string;
  userId: string;
  isActive: boolean;
  user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    isActive: boolean;
  };
  skills: Array<{ skill: { id: string; name: string } }>;
  properties: Array<{ property: { id: string; name: string; address: string } }>;
};

export type OrgUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
};

export async function listProperties() {
  const res = await apiFetch<{ data: Property[] }>("/api/v1/properties");
  return res.data;
}

export async function createProperty(input: { name: string; address: string }) {
  const res = await apiFetch<{ data: Property }>("/api/v1/properties", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function listUnits(propertyId?: string) {
  const qs = propertyId ? `?propertyId=${encodeURIComponent(propertyId)}` : "";
  const res = await apiFetch<{ data: Unit[] }>(`/api/v1/units${qs}`);
  return res.data;
}

export async function createUnit(input: {
  propertyId: string;
  label: string;
  floor?: number;
}) {
  const res = await apiFetch<{ data: Unit }>("/api/v1/units", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function listResidents() {
  const res = await apiFetch<{ data: Resident[] }>("/api/v1/residents");
  return res.data;
}

export async function createResident(input: {
  unitId: string;
  userId?: string;
  name: string;
  email: string;
  phone?: string;
}) {
  const res = await apiFetch<{ data: Resident }>("/api/v1/residents", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function listSkills() {
  const res = await apiFetch<{ data: Skill[] }>("/api/v1/skills");
  return res.data;
}

export async function createSkill(input: { name: string }) {
  const res = await apiFetch<{ data: Skill }>("/api/v1/skills", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function listTechnicians(propertyId?: string) {
  const qs = propertyId ? `?propertyId=${encodeURIComponent(propertyId)}` : "";
  const res = await apiFetch<{ data: TechnicianProfile[] }>(
    `/api/v1/technicians${qs}`,
  );
  return res.data;
}

export async function setTechnicianSkills(
  technicianId: string,
  skillIds: string[],
) {
  const res = await apiFetch<{ data: TechnicianProfile }>(
    `/api/v1/technicians/${technicianId}/skills`,
    {
      method: "PUT",
      body: JSON.stringify({ skillIds }),
    },
  );
  return res.data;
}

export async function setTechnicianProperties(
  technicianId: string,
  propertyIds: string[],
) {
  const res = await apiFetch<{ data: TechnicianProfile }>(
    `/api/v1/technicians/${technicianId}/properties`,
    {
      method: "PUT",
      body: JSON.stringify({ propertyIds }),
    },
  );
  return res.data;
}

export async function listUsers(role?: UserRole) {
  const qs = role ? `?role=${encodeURIComponent(role)}` : "";
  const res = await apiFetch<{ data: OrgUser[] }>(`/api/v1/users${qs}`);
  return res.data;
}

export async function createUser(input: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}) {
  const res = await apiFetch<{ data: OrgUser }>("/api/v1/users", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}
