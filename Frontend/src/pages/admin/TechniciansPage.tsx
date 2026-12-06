import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate } from "react-router-dom";

import { Button } from "../../components/ui/Button";
import { useAuth } from "../../context/auth";
import { ApiError } from "../../services/api";
import type { UserRole } from "../../services/auth.api";
import {
  createSkill,
  createUser,
  listProperties,
  listSkills,
  listTechnicians,
  listUsers,
  setTechnicianProperties,
  setTechnicianSkills,
} from "../../services/organisation.api";

export function TechniciansPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === "ORGANIZATION_ADMIN";
  const isStaff =
    user?.role === "ORGANIZATION_ADMIN" || user?.role === "SERVICE_DESK";
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [skillName, setSkillName] = useState("");
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState<UserRole>("TECHNICIAN");

  const skillsQuery = useQuery({
    queryKey: ["skills"],
    queryFn: listSkills,
    enabled: isStaff,
  });
  const propertiesQuery = useQuery({
    queryKey: ["properties"],
    queryFn: listProperties,
    enabled: isStaff,
  });
  const techniciansQuery = useQuery({
    queryKey: ["technicians"],
    queryFn: () => listTechnicians(),
    enabled: isStaff,
  });
  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => listUsers(),
    enabled: isStaff,
  });

  const addSkillMutation = useMutation({
    mutationFn: () => createSkill({ name: skillName.trim() }),
    onSuccess: async () => {
      setErrorMsg(null);
      setSkillName("");
      await queryClient.invalidateQueries({ queryKey: ["skills"] });
    },
    onError: (err) =>
      setErrorMsg(
        err instanceof ApiError ? err.message : "Could not add skill.",
      ),
  });

  const addUserMutation = useMutation({
    mutationFn: () =>
      createUser({
        name: newUserName.trim(),
        email: newUserEmail.trim(),
        password: newUserPassword,
        role: newUserRole,
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setNewUserName("");
      setNewUserEmail("");
      setNewUserPassword("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["users"] }),
        queryClient.invalidateQueries({ queryKey: ["technicians"] }),
      ]);
    },
    onError: (err) =>
      setErrorMsg(
        err instanceof ApiError ? err.message : "Could not create user.",
      ),
  });

  const updateSkillsMutation = useMutation({
    mutationFn: ({ techId, skillIds }: { techId: string; skillIds: string[] }) =>
      setTechnicianSkills(techId, skillIds),
    onSuccess: async () => {
      setErrorMsg(null);
      await queryClient.invalidateQueries({ queryKey: ["technicians"] });
    },
    onError: (err) =>
      setErrorMsg(
        err instanceof ApiError ? err.message : "Could not update skills.",
      ),
  });

  const updatePropertiesMutation = useMutation({
    mutationFn: ({
      techId,
      propertyIds,
    }: {
      techId: string;
      propertyIds: string[];
    }) => setTechnicianProperties(techId, propertyIds),
    onSuccess: async () => {
      setErrorMsg(null);
      await queryClient.invalidateQueries({ queryKey: ["technicians"] });
    },
    onError: (err) =>
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Could not update property coverage.",
      ),
  });

  if (!isStaff) {
    return <Navigate to="/tickets" replace />;
  }

  const skills = skillsQuery.data ?? [];
  const properties = propertiesQuery.data ?? [];
  const technicians = techniciansQuery.data ?? [];
  const orgUsers = usersQuery.data ?? [];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-[-0.02em]">
        Technicians, Skills & Users
      </h1>

      {errorMsg && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-danger">
          {errorMsg}
        </p>
      )}

      {/* Skills */}
      <section className="rounded-xl bg-surface p-6 shadow-sm">
        <h2 className="text-lg font-semibold">Skills ({skills.length})</h2>
        {isAdmin && (
          <form
            className="mt-3 flex flex-wrap gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              addSkillMutation.mutate();
            }}
          >
            <input
              aria-label="Skill name"
              placeholder="e.g. Plumbing, Electrical, HVAC"
              value={skillName}
              onChange={(e) => setSkillName(e.target.value)}
              required
              className="min-w-60 rounded-lg border border-border px-3 py-2 text-sm"
            />
            <Button type="submit" disabled={addSkillMutation.isPending}>
              Add skill
            </Button>
          </form>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {skills.map((skill) => (
            <span
              key={skill.id}
              className="rounded-full bg-primary-50 px-3 py-1 text-xs font-semibold text-primary-700"
            >
              {skill.name}
            </span>
          ))}
        </div>
      </section>

      {/* Technicians coverage */}
      <section className="rounded-xl bg-surface p-6 shadow-sm">
        <h2 className="text-lg font-semibold">
          Technician Skills & Property Coverage ({technicians.length})
        </h2>
        <div className="mt-4 space-y-4">
          {technicians.map((tech) => {
            const techSkillIds = tech.skills.map((s) => s.skill.id);
            const techPropIds = tech.properties.map((p) => p.property.id);

            return (
              <div
                key={tech.id}
                className="rounded-lg border border-border p-4"
              >
                <p className="font-semibold">
                  {tech.user.name}{" "}
                  <span className="font-normal text-muted">
                    ({tech.user.email})
                  </span>
                </p>

                <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold text-muted uppercase">
                      Skills
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {skills.map((skill) => {
                        const checked = techSkillIds.includes(skill.id);
                        return (
                          <label
                            key={skill.id}
                            className="inline-flex items-center gap-1.5 rounded border border-border px-2.5 py-1 text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!isAdmin}
                              onChange={() => {
                                const next = checked
                                  ? techSkillIds.filter((id) => id !== skill.id)
                                  : [...techSkillIds, skill.id];
                                updateSkillsMutation.mutate({
                                  techId: tech.id,
                                  skillIds: next,
                                });
                              }}
                            />
                            {skill.name}
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-muted uppercase">
                      Covered properties
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {properties.map((prop) => {
                        const checked = techPropIds.includes(prop.id);
                        return (
                          <label
                            key={prop.id}
                            className="inline-flex items-center gap-1.5 rounded border border-border px-2.5 py-1 text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!isAdmin}
                              onChange={() => {
                                const next = checked
                                  ? techPropIds.filter((id) => id !== prop.id)
                                  : [...techPropIds, prop.id];
                                updatePropertiesMutation.mutate({
                                  techId: tech.id,
                                  propertyIds: next,
                                });
                              }}
                            />
                            {prop.name}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
          {technicians.length === 0 && (
            <p className="text-sm text-muted">
              No technicians yet. Create a Technician user below.
            </p>
          )}
        </div>
      </section>

      {/* Organization Users */}
      <section className="rounded-xl bg-surface p-6 shadow-sm">
        <h2 className="text-lg font-semibold">
          Organisation Users ({orgUsers.length})
        </h2>

        {isAdmin && (
          <form
            className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-5"
            onSubmit={(e) => {
              e.preventDefault();
              addUserMutation.mutate();
            }}
          >
            <input
              aria-label="User name"
              placeholder="Full name"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              required
              className="rounded-lg border border-border px-3 py-2 text-sm"
            />
            <input
              aria-label="User email"
              type="email"
              placeholder="Work email"
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              required
              className="rounded-lg border border-border px-3 py-2 text-sm"
            />
            <input
              aria-label="Temporary password"
              type="password"
              placeholder="Password (min 8 chars)"
              value={newUserPassword}
              onChange={(e) => setNewUserPassword(e.target.value)}
              required
              minLength={8}
              className="rounded-lg border border-border px-3 py-2 text-sm"
            />
            <select
              aria-label="User role"
              value={newUserRole}
              onChange={(e) => setNewUserRole(e.target.value as UserRole)}
              className="rounded-lg border border-border px-3 py-2 text-sm"
            >
              <option value="TECHNICIAN">Technician</option>
              <option value="SERVICE_DESK">Service desk</option>
              <option value="RESIDENT">Resident</option>
              <option value="ORGANIZATION_ADMIN">Organisation admin</option>
            </select>
            <Button type="submit" disabled={addUserMutation.isPending}>
              Create user
            </Button>
          </form>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">Email</th>
                <th className="py-2">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {orgUsers.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-4 font-semibold">{u.name}</td>
                  <td className="py-2.5 pr-4">{u.email}</td>
                  <td className="py-2.5 text-muted">{u.role}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
