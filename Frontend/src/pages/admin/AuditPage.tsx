import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate } from "react-router-dom";

import { Button } from "../../components/ui/Button";
import { useAuth } from "../../context/auth";
import {
  listAuditLogs,
  listDeadLetterJobs,
  replayDeadLetterJob,
} from "../../services/admin.api";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "medium",
});

export function AuditPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [entityFilter, setEntityFilter] = useState("");
  const [replayNotice, setReplayNotice] = useState<string | null>(null);
  const [replayError, setReplayError] = useState<string | null>(null);

  const auditQuery = useQuery({
    queryKey: ["audit-logs", entityFilter],
    queryFn: () =>
      listAuditLogs({
        entity: entityFilter || undefined,
        limit: 50,
      }),
    enabled: user?.role === "ORGANIZATION_ADMIN",
  });

  const dlqQuery = useQuery({
    queryKey: ["dead-letter-jobs"],
    queryFn: listDeadLetterJobs,
    enabled: user?.role === "ORGANIZATION_ADMIN",
  });

  const replayMutation = useMutation({
    mutationFn: (jobId: string) => replayDeadLetterJob(jobId),
    onSuccess: async () => {
      setReplayError(null);
      setReplayNotice("Dead-letter job replayed into its queue.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["dead-letter-jobs"] }),
        queryClient.invalidateQueries({ queryKey: ["audit-logs"] }),
      ]);
    },
    onError: (err) => {
      setReplayNotice(null);
      setReplayError(
        err instanceof Error ? err.message : "Failed to replay dead-letter job.",
      );
    },
  });

  if (user?.role !== "ORGANIZATION_ADMIN") {
    return <Navigate to="/tickets" replace />;
  }

  const auditEntries = auditQuery.data ?? [];
  const dlqJobs = dlqQuery.data ?? [];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-[-0.02em]">
        Audit Log & Dead-Letter Jobs
      </h1>

      {replayNotice && (
        <p role="status" className="rounded-lg bg-green-100 px-4 py-3 text-sm text-green-800">
          {replayNotice}
        </p>
      )}
      {replayError && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-danger">
          {replayError}
        </p>
      )}

      {/* Audit Log (NFR-09) */}
      <section className="rounded-xl bg-surface p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Audit Trail (NFR-09)</h2>
          <select
            aria-label="Filter audit by entity"
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="rounded-lg border border-border px-3 py-1.5 text-sm"
          >
            <option value="">All entities</option>
            <option value="Ticket">Ticket</option>
            <option value="Comment">Comment</option>
            <option value="Attachment">Attachment</option>
            <option value="Property">Property</option>
            <option value="Unit">Unit</option>
            <option value="Resident">Resident</option>
            <option value="Technician">Technician</option>
            <option value="User">User</option>
            <option value="DeadLetterJob">DeadLetterJob</option>
          </select>
        </div>

        {auditQuery.isError && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-danger">
            Could not load audit trail. Please refresh.
          </p>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                <th className="py-2 pr-4">When</th>
                <th className="py-2 pr-4">Actor</th>
                <th className="py-2 pr-4">Entity</th>
                <th className="py-2 pr-4">Action</th>
                <th className="py-2">Changes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {auditEntries.map((entry) => (
                <tr key={entry.id}>
                  <td className="py-2.5 pr-4 whitespace-nowrap text-xs text-muted">
                    {dateFormat.format(new Date(entry.createdAt))}
                  </td>
                  <td className="py-2.5 pr-4">
                    <span className="font-semibold">
                      {entry.actor?.name ?? entry.actorId?.slice(0, 8) ?? "System"}
                    </span>
                    {entry.actorRole && (
                      <span className="block text-xs text-muted">
                        {entry.actorRole}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-xs">
                    {entry.entity} ({entry.entityId.slice(0, 8)})
                  </td>
                  <td className="py-2.5 pr-4 font-semibold">{entry.action}</td>
                  <td className="max-w-xs truncate py-2.5 font-mono text-xs text-muted">
                    {entry.newValue ? JSON.stringify(entry.newValue) : "—"}
                  </td>
                </tr>
              ))}
              {auditEntries.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-muted">
                    No audit entries recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dead-Letter Queue (NFR-06) */}
      <section className="rounded-xl bg-surface p-6 shadow-sm">
        <h2 className="text-lg font-semibold">
          Dead-Letter Queue ({dlqJobs.length})
        </h2>
        {auditQuery.isError && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-danger">
            Could not load audit trail. Please refresh.
          </p>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                <th className="py-2 pr-4">Created</th>
                <th className="py-2 pr-4">Queue / Job</th>
                <th className="py-2 pr-4">Error</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {dlqJobs.map((job) => (
                <tr key={job.id}>
                  <td className="py-2.5 pr-4 text-xs text-muted">
                    {dateFormat.format(new Date(job.createdAt))}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-xs">
                    {job.queueName} · {job.jobName}
                  </td>
                  <td className="max-w-sm py-2.5 pr-4 text-xs text-danger">
                    {job.errorMessage}
                  </td>
                  <td className="py-2.5 pr-4 text-xs font-semibold">
                    {job.status} ({job.attemptsMade} attempts)
                  </td>
                  <td className="py-2.5">
                    <Button
                      variant="secondary"
                      disabled={replayMutation.isPending}
                      onClick={() => replayMutation.mutate(job.id)}
                    >
                      Replay
                    </Button>
                  </td>
                </tr>
              ))}
              {dlqJobs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-muted">
                    No failed jobs in the dead-letter queue.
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
