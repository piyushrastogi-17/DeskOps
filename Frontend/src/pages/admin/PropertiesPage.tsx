import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate } from "react-router-dom";

import { Button } from "../../components/ui/Button";
import { useAuth } from "../../context/auth";
import { ApiError } from "../../services/api";
import {
  createProperty,
  createResident,
  createUnit,
  listProperties,
  listResidents,
  listUnits,
} from "../../services/organisation.api";

export function PropertiesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === "ORGANIZATION_ADMIN";
  const isStaff =
    user?.role === "ORGANIZATION_ADMIN" || user?.role === "SERVICE_DESK";
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [propName, setPropName] = useState("");
  const [propAddress, setPropAddress] = useState("");

  const [unitPropertyId, setUnitPropertyId] = useState("");
  const [unitLabel, setUnitLabel] = useState("");
  const [unitFloor, setUnitFloor] = useState("");

  const [resUnitId, setResUnitId] = useState("");
  const [resName, setResName] = useState("");
  const [resEmail, setResEmail] = useState("");
  const [resPhone, setResPhone] = useState("");

  const propertiesQuery = useQuery({
    queryKey: ["properties"],
    queryFn: listProperties,
    enabled: isStaff,
  });
  const unitsQuery = useQuery({
    queryKey: ["units"],
    queryFn: () => listUnits(),
    enabled: isStaff,
  });
  const residentsQuery = useQuery({
    queryKey: ["residents"],
    queryFn: listResidents,
    enabled: isStaff,
  });

  const addProperty = useMutation({
    mutationFn: () =>
      createProperty({ name: propName.trim(), address: propAddress.trim() }),
    onSuccess: async () => {
      setErrorMsg(null);
      setPropName("");
      setPropAddress("");
      await queryClient.invalidateQueries({ queryKey: ["properties"] });
    },
    onError: (err) =>
      setErrorMsg(
        err instanceof ApiError ? err.message : "Could not create property.",
      ),
  });

  const addUnit = useMutation({
    mutationFn: () =>
      createUnit({
        propertyId: unitPropertyId,
        label: unitLabel.trim(),
        floor: unitFloor.trim() ? Number.parseInt(unitFloor, 10) : undefined,
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setUnitLabel("");
      setUnitFloor("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["units"] }),
        queryClient.invalidateQueries({ queryKey: ["properties"] }),
      ]);
    },
    onError: (err) =>
      setErrorMsg(
        err instanceof ApiError ? err.message : "Could not create unit.",
      ),
  });

  const addResident = useMutation({
    mutationFn: () =>
      createResident({
        unitId: resUnitId,
        name: resName.trim(),
        email: resEmail.trim(),
        phone: resPhone.trim() || undefined,
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setResName("");
      setResEmail("");
      setResPhone("");
      await queryClient.invalidateQueries({ queryKey: ["residents"] });
    },
    onError: (err) =>
      setErrorMsg(
        err instanceof ApiError ? err.message : "Could not add resident.",
      ),
  });

  if (!isStaff) {
    return <Navigate to="/tickets" replace />;
  }

  const properties = propertiesQuery.data ?? [];
  const units = unitsQuery.data ?? [];
  const residents = residentsQuery.data ?? [];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-[-0.02em]">
        Properties, Units & Residents
      </h1>

      {errorMsg && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-danger">
          {errorMsg}
        </p>
      )}

      {/* Properties */}
      <section className="rounded-xl bg-surface p-6 shadow-sm">
        <h2 className="text-lg font-semibold">Properties ({properties.length})</h2>

        {isAdmin && (
          <form
            className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              addProperty.mutate();
            }}
          >
            <input
              aria-label="Property name"
              placeholder="Property name (e.g. Tower A)"
              value={propName}
              onChange={(e) => setPropName(e.target.value)}
              required
              className="rounded-lg border border-border px-3 py-2 text-sm"
            />
            <input
              aria-label="Property address"
              placeholder="Address"
              value={propAddress}
              onChange={(e) => setPropAddress(e.target.value)}
              required
              className="rounded-lg border border-border px-3 py-2 text-sm"
            />
            <Button type="submit" disabled={addProperty.isPending}>
              {addProperty.isPending ? "Adding..." : "Add property"}
            </Button>
          </form>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">Address</th>
                <th className="py-2 pr-4">Units</th>
                <th className="py-2">Tickets</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {properties.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 pr-4 font-semibold">{p.name}</td>
                  <td className="py-2.5 pr-4 text-muted">{p.address}</td>
                  <td className="py-2.5 pr-4">{p._count?.units ?? 0}</td>
                  <td className="py-2.5">{p._count?.tickets ?? 0}</td>
                </tr>
              ))}
              {properties.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-4 text-muted">
                    No properties added yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Units */}
      <section className="rounded-xl bg-surface p-6 shadow-sm">
        <h2 className="text-lg font-semibold">Units ({units.length})</h2>

        {isAdmin && properties.length > 0 && (
          <form
            className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              addUnit.mutate();
            }}
          >
            <select
              aria-label="Unit property"
              value={unitPropertyId}
              onChange={(e) => setUnitPropertyId(e.target.value)}
              required
              className="rounded-lg border border-border px-3 py-2 text-sm"
            >
              <option value="">Select property...</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              aria-label="Unit label"
              placeholder="Unit label (e.g. A-402)"
              value={unitLabel}
              onChange={(e) => setUnitLabel(e.target.value)}
              required
              className="rounded-lg border border-border px-3 py-2 text-sm"
            />
            <input
              aria-label="Floor number"
              type="number"
              placeholder="Floor (optional)"
              value={unitFloor}
              onChange={(e) => setUnitFloor(e.target.value)}
              className="rounded-lg border border-border px-3 py-2 text-sm"
            />
            <Button type="submit" disabled={addUnit.isPending}>
              {addUnit.isPending ? "Adding..." : "Add unit"}
            </Button>
          </form>
        )}

        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {units.map((u) => (
            <li key={u.id} className="rounded-lg border border-border p-3 text-sm">
              <p className="font-semibold">{u.label}</p>
              <p className="text-xs text-muted">
                {u.property?.name}
                {u.floor !== null ? ` · Floor ${u.floor}` : ""}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {/* Residents */}
      <section className="rounded-xl bg-surface p-6 shadow-sm">
        <h2 className="text-lg font-semibold">Residents ({residents.length})</h2>

        {units.length > 0 && (
          <form
            className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-5"
            onSubmit={(e) => {
              e.preventDefault();
              addResident.mutate();
            }}
          >
            <select
              aria-label="Resident unit"
              value={resUnitId}
              onChange={(e) => setResUnitId(e.target.value)}
              required
              className="rounded-lg border border-border px-3 py-2 text-sm"
            >
              <option value="">Select unit...</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.property?.name} — {u.label}
                </option>
              ))}
            </select>
            <input
              aria-label="Resident name"
              placeholder="Full name"
              value={resName}
              onChange={(e) => setResName(e.target.value)}
              required
              className="rounded-lg border border-border px-3 py-2 text-sm"
            />
            <input
              aria-label="Resident email"
              type="email"
              placeholder="Email"
              value={resEmail}
              onChange={(e) => setResEmail(e.target.value)}
              required
              className="rounded-lg border border-border px-3 py-2 text-sm"
            />
            <input
              aria-label="Resident phone"
              placeholder="Phone (optional)"
              value={resPhone}
              onChange={(e) => setResPhone(e.target.value)}
              className="rounded-lg border border-border px-3 py-2 text-sm"
            />
            <Button type="submit" disabled={addResident.isPending}>
              {addResident.isPending ? "Saving..." : "Associate resident"}
            </Button>
          </form>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">Email</th>
                <th className="py-2 pr-4">Property / Unit</th>
                <th className="py-2">Phone</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {residents.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 pr-4 font-semibold">{r.name}</td>
                  <td className="py-2.5 pr-4">{r.email}</td>
                  <td className="py-2.5 pr-4 text-muted">
                    {r.unit?.property?.name} · {r.unit?.label}
                  </td>
                  <td className="py-2.5 text-muted">{r.phone ?? "—"}</td>
                </tr>
              ))}
              {residents.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-4 text-muted">
                    No residents associated yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
