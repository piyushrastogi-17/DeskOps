import { apiFetch } from "./api";

export type AuditLogEntry = {
  id: string;
  organizationId: string;
  actorId: string | null;
  actorRole: string | null;
  actor?: { id: string; name: string; email: string; role: string } | null;
  entity: string;
  entityId: string;
  action: string;
  previousValue: unknown;
  newValue: unknown;
  requestId: string | null;
  createdAt: string;
};

export type DeadLetterJob = {
  id: string;
  queueName: string;
  jobId: string;
  jobName: string;
  payload: Record<string, unknown>;
  errorMessage: string;
  attemptsMade: number;
  status: "FAILED" | "REPLAYED";
  replayedAt: string | null;
  createdAt: string;
};

export async function listAuditLogs(filters?: {
  entity?: string;
  action?: string;
  limit?: number;
}) {
  const params = new URLSearchParams();
  if (filters?.entity) params.set("entity", filters.entity);
  if (filters?.action) params.set("action", filters.action);
  if (filters?.limit) params.set("limit", String(filters.limit));

  const qs = params.toString();
  const res = await apiFetch<{ data: AuditLogEntry[] }>(
    `/api/v1/audit${qs ? `?${qs}` : ""}`,
  );
  return res.data;
}

export async function listDeadLetterJobs() {
  const res = await apiFetch<{ data: DeadLetterJob[] }>(
    "/api/v1/admin/dead-letter",
  );
  return res.data;
}

export async function replayDeadLetterJob(jobId: string) {
  const res = await apiFetch<{ data: DeadLetterJob }>(
    `/api/v1/admin/dead-letter/${jobId}/replay`,
    { method: "POST" },
  );
  return res.data;
}
