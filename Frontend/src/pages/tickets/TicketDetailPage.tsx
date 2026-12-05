import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";

import { Button } from "../../components/ui/Button";
import { useAuth } from "../../context/auth";
import { PriorityBadge, StatusBadge } from "../../features/tickets/TicketBadges";
import { statusLabels } from "../../features/tickets/labels";
import { ApiError } from "../../services/api";
import { listTechnicians } from "../../services/organisation.api";
import { useTicketRealtime } from "../../services/socket";
import {
  assignTicket,
  createComment,
  deleteAttachment,
  getTicket,
  listAttachments,
  listComments,
  listTickets,
  mergeTicket,
  REOPEN_REASON_CODES,
  updateTicketStatus,
  uploadAttachment,
  type ReopenReasonCode,
  type TicketStatus,
} from "../../services/ticket.api";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
});

const REOPEN_LABELS: Record<ReopenReasonCode, string> = {
  ISSUE_NOT_FIXED: "Issue not fixed",
  ISSUE_RECURRED: "Issue recurred",
  INCORRECT_RESOLUTION: "Incorrect resolution",
  OTHER: "Other",
};

function getLegalTransitions(status: TicketStatus): TicketStatus[] {
  const map: Record<TicketStatus, TicketStatus[]> = {
    NEW: ["TRIAGED"],
    TRIAGED: [],
    ASSIGNED: ["IN_PROGRESS"],
    IN_PROGRESS: ["ON_HOLD", "RESOLVED"],
    ON_HOLD: ["IN_PROGRESS"],
    RESOLVED: ["CLOSED"],
    CLOSED: [],
  };
  return map[status] ?? [];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TicketDetailPage() {
  const { ticketId = "" } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { connected } = useTicketRealtime(ticketId);

  const [renderedAt] = useState(() => Date.now());
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Comment state
  const [commentText, setCommentText] = useState("");
  const [isInternalComment, setIsInternalComment] = useState(false);

  // Assignment state
  const [selectedTechId, setSelectedTechId] = useState("");

  // Haldora Reopen modal state
  const [showReopenModal, setShowReopenModal] = useState(false);
  const [reopenReason, setReopenReason] =
    useState<ReopenReasonCode>("ISSUE_NOT_FIXED");

  // CR-1 Merge modal state
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [targetOriginalId, setTargetOriginalId] = useState("");

  const isStaff =
    user?.role === "ORGANIZATION_ADMIN" ||
    user?.role === "SERVICE_DESK" ||
    user?.role === "TECHNICIAN";
  const isDeskOrAdmin =
    user?.role === "ORGANIZATION_ADMIN" || user?.role === "SERVICE_DESK";
  const isAdmin = user?.role === "ORGANIZATION_ADMIN";

  const ticketQuery = useQuery({
    queryKey: ["ticket", ticketId],
    queryFn: () => getTicket(ticketId),
    enabled: Boolean(ticketId),
  });

  const commentsQuery = useQuery({
    queryKey: ["comments", ticketId],
    queryFn: () => listComments(ticketId),
    enabled: Boolean(ticketId),
  });

  const attachmentsQuery = useQuery({
    queryKey: ["attachments", ticketId],
    queryFn: () => listAttachments(ticketId),
    enabled: Boolean(ticketId),
  });

  const techniciansQuery = useQuery({
    queryKey: ["technicians", ticketQuery.data?.propertyId ?? "all"],
    queryFn: () => listTechnicians(ticketQuery.data?.propertyId ?? undefined),
    enabled: isDeskOrAdmin && ticketQuery.isSuccess,
  });

  const allTicketsQuery = useQuery({
    queryKey: ["tickets", "merge-candidates"],
    queryFn: () => listTickets({ limit: 100 }),
    enabled: isDeskOrAdmin && showMergeModal,
  });

  async function refreshAll() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["ticket", ticketId] }),
      queryClient.invalidateQueries({ queryKey: ["comments", ticketId] }),
      queryClient.invalidateQueries({ queryKey: ["attachments", ticketId] }),
      queryClient.invalidateQueries({ queryKey: ["tickets"] }),
    ]);
  }

  function reportError(error: unknown, fallback: string) {
    setActionSuccess(null);
    setActionError(
      error instanceof ApiError && error.status < 500
        ? error.message
        : error instanceof Error
          ? error.message
          : fallback,
    );
  }

  const transitionMutation = useMutation({
    mutationFn: ({
      status,
      reasonCode,
    }: {
      status: TicketStatus;
      reasonCode?: ReopenReasonCode;
    }) => updateTicketStatus(ticketId, status, reasonCode),
    onSuccess: async (_data, vars) => {
      setActionError(null);
      setShowReopenModal(false);
      setActionSuccess(
        vars.reasonCode
          ? "Ticket reopened under Haldora Suites 7-day policy."
          : `Status updated to ${statusLabels[vars.status]}.`,
      );
      await refreshAll();
    },
    onError: (err) => reportError(err, "Failed to update ticket status."),
  });

  const assignMutation = useMutation({
    mutationFn: (techUserId: string) => assignTicket(ticketId, techUserId),
    onSuccess: async () => {
      setActionError(null);
      setSelectedTechId("");
      setActionSuccess("Technician assigned successfully.");
      await refreshAll();
    },
    onError: (err) => reportError(err, "Failed to assign technician."),
  });

  const mergeMutation = useMutation({
    mutationFn: (originalId: string) => mergeTicket(ticketId, originalId),
    onSuccess: async () => {
      setActionError(null);
      setShowMergeModal(false);
      setTargetOriginalId("");
      setActionSuccess(
        "Duplicate ticket merged and closed. Comments and watchers moved to the original ticket.",
      );
      await refreshAll();
    },
    onError: (err) => reportError(err, "Failed to merge duplicate ticket."),
  });

  const commentMutation = useMutation({
    mutationFn: () =>
      createComment(ticketId, {
        content: commentText.trim(),
        isInternal: isStaff ? isInternalComment : false,
      }),
    onSuccess: async () => {
      setActionError(null);
      setCommentText("");
      setIsInternalComment(false);
      await queryClient.invalidateQueries({ queryKey: ["comments", ticketId] });
    },
    onError: (err) => reportError(err, "Failed to post comment."),
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => uploadAttachment(ticketId, file),
    onSuccess: async () => {
      setActionError(null);
      setActionSuccess("Attachment uploaded and verified.");
      await queryClient.invalidateQueries({
        queryKey: ["attachments", ticketId],
      });
    },
    onError: (err) => reportError(err, "Failed to upload attachment."),
  });

  const deleteAttachmentMutation = useMutation({
    mutationFn: (attachmentId: string) =>
      deleteAttachment(ticketId, attachmentId),
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({
        queryKey: ["attachments", ticketId],
      });
    },
    onError: (err) => reportError(err, "Failed to delete attachment."),
  });

  if (ticketQuery.isPending) {
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="h-8 w-40 animate-pulse rounded bg-surface" />
        <div className="h-64 animate-pulse rounded-xl bg-surface" />
      </div>
    );
  }

  if (ticketQuery.isError || !ticketQuery.data) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl bg-surface p-6 shadow-sm">
        <p role="alert" className="text-danger">
          {ticketQuery.error instanceof ApiError &&
          ticketQuery.error.status === 404
            ? "Ticket not found or you do not have access."
            : "We could not load this ticket."}
        </p>
        <Link
          to="/tickets"
          className="mt-4 inline-block text-sm font-semibold text-primary-600 hover:underline"
        >
          ← Back to tickets
        </Link>
      </div>
    );
  }

  const ticket = ticketQuery.data;
  const comments = commentsQuery.data ?? [];
  const attachments = attachmentsQuery.data ?? [];
  const technicians = techniciansQuery.data ?? [];
  const legalTransitions = isStaff ? getLegalTransitions(ticket.status) : [];

  const withinReopenWindow =
    ticket.status === "RESOLVED" &&
    Boolean(ticket.reopenUntil) &&
    new Date(ticket.reopenUntil!).getTime() >= renderedAt;
  const canReopen = isStaff && withinReopenWindow;

  const mergeCandidates = (allTicketsQuery.data?.items ?? []).filter(
    (t) => t.id !== ticket.id && !t.mergedIntoId,
  );

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/tickets"
          className="text-sm font-semibold text-primary-600 hover:underline"
        >
          ← Back to tickets
        </Link>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
            connected
              ? "bg-green-100 text-green-800"
              : "bg-gray-100 text-muted"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${connected ? "bg-success" : "bg-muted"}`}
          />
          {connected ? "Real-time sync active" : "Connecting..."}
        </span>
      </div>

      {/* Header */}
      <div className="rounded-xl bg-surface p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold text-muted">
                #{ticket.id.slice(0, 8).toUpperCase()}
              </span>
              {ticket.replyToken && (
                <span className="rounded bg-canvas px-2 py-0.5 font-mono text-xs text-muted">
                  Email token: {ticket.replyToken}
                </span>
              )}
              <StatusBadge status={ticket.status} />
              <PriorityBadge priority={ticket.priority} />
            </div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em]">
              {ticket.title}
            </h1>
          </div>

          {isDeskOrAdmin && !ticket.mergedIntoId && (
            <Button
              variant="secondary"
              onClick={() => setShowMergeModal(true)}
            >
              Merge duplicate
            </Button>
          )}
        </div>

        {ticket.mergedIntoId && (
          <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            This duplicate ticket was merged and closed.{" "}
            <Link
              to={`/tickets/${ticket.mergedIntoId}`}
              className="font-semibold underline"
            >
              View original ticket →
            </Link>
          </div>
        )}
      </div>

      {actionError && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-danger"
        >
          {actionError}
        </p>
      )}
      {actionSuccess && (
        <p
          role="status"
          className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800"
        >
          {actionSuccess}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main Column */}
        <div className="flex flex-col gap-6 lg:col-span-2">
          {/* Description */}
          <section className="rounded-xl bg-surface p-6 shadow-sm">
            <h2 className="text-base font-semibold">Description</h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink">
              {ticket.description}
            </p>
          </section>

          {/* Attachments (FR-1.04) */}
          <section className="rounded-xl bg-surface p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold">
                Attachments ({attachments.length})
              </h2>
              {!ticket.mergedIntoId && (
                <label className="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-sm font-semibold text-primary-600 hover:bg-primary-50">
                  {uploadMutation.isPending ? "Uploading..." : "Upload image / PDF"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                    className="sr-only"
                    disabled={uploadMutation.isPending}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        uploadMutation.mutate(file);
                        e.target.value = "";
                      }
                    }}
                  />
                </label>
              )}
            </div>

            {attachments.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No attachments uploaded yet. Supported: PNG, JPEG, WEBP, GIF, PDF.
              </p>
            ) : (
              <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {attachments.map((att) => (
                  <li
                    key={att.id}
                    className="flex items-center gap-3 rounded-lg border border-border p-3"
                  >
                    {att.thumbnailUrl ? (
                      <img
                        src={att.thumbnailUrl}
                        alt={att.originalFileName}
                        className="h-14 w-14 shrink-0 rounded object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded bg-canvas text-xs font-semibold text-muted">
                        {att.contentType === "application/pdf" ? "PDF" : "FILE"}
                      </div>
                    )}
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="truncate font-semibold">
                        {att.originalFileName}
                      </p>
                      <p className="text-xs text-muted">
                        {formatBytes(att.sizeBytes)} · {att.status}
                      </p>
                      <div className="mt-1 flex gap-3 text-xs">
                        <a
                          href={att.downloadUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-primary-600 hover:underline"
                        >
                          Download
                        </a>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => deleteAttachmentMutation.mutate(att.id)}
                            className="font-semibold text-danger hover:underline"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Comments (FR-1.07) */}
          <section className="rounded-xl bg-surface p-6 shadow-sm">
            <h2 className="text-base font-semibold">
              Conversation ({comments.length})
            </h2>

            {comments.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No comments yet.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {comments.map((comment) => (
                  <li
                    key={comment.id}
                    className={`rounded-lg border p-4 text-sm ${
                      comment.isInternal
                        ? "border-amber-300 bg-amber-50/70"
                        : "border-border bg-canvas/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-ink">
                          {comment.author?.name ?? "User"}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${
                            comment.isInternal
                              ? "bg-amber-200 text-amber-900"
                              : "bg-primary-100 text-primary-700"
                          }`}
                        >
                          {comment.isInternal ? "Internal note" : "Public"}
                        </span>
                      </div>
                      <span className="text-muted">
                        {dateFormat.format(new Date(comment.createdAt))}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-ink">
                      {comment.content}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            {!ticket.mergedIntoId && (
              <form
                className="mt-5 space-y-3 border-t border-border pt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!commentText.trim()) return;
                  commentMutation.mutate();
                }}
              >
                {isStaff && (
                  <div className="flex gap-2" role="radiogroup" aria-label="Comment visibility">
                    <button
                      type="button"
                      onClick={() => setIsInternalComment(false)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        !isInternalComment
                          ? "bg-primary-600 text-surface"
                          : "border border-border text-muted"
                      }`}
                    >
                      Public comment
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsInternalComment(true)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        isInternalComment
                          ? "bg-amber-600 text-surface"
                          : "border border-border text-muted"
                      }`}
                    >
                      Internal staff note
                    </button>
                  </div>
                )}

                <label htmlFor="comment-box" className="sr-only">
                  Add a comment
                </label>
                <textarea
                  id="comment-box"
                  rows={3}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={
                    isInternalComment
                      ? "Write an internal note (hidden from residents)..."
                      : "Write a public reply..."
                  }
                  className="w-full rounded-lg border border-border p-3 text-sm"
                />
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    disabled={commentMutation.isPending || !commentText.trim()}
                  >
                    {commentMutation.isPending
                      ? "Posting..."
                      : isInternalComment
                        ? "Post internal note"
                        : "Post comment"}
                  </Button>
                </div>
              </form>
            )}
          </section>

          {/* Activity Timeline (FR-1.03) */}
          <section className="rounded-xl bg-surface p-6 shadow-sm">
            <h2 className="text-base font-semibold">Activity timeline</h2>
            {ticket.events.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No lifecycle transitions recorded yet.
              </p>
            ) : (
              <ol className="mt-4 space-y-3 border-l-2 border-primary-100 pl-4">
                {ticket.events.map((event) => (
                  <li key={event.id} className="text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        {event.eventType.replace(/_/g, " ")}
                        {event.previousStatus && event.newStatus
                          ? `: ${statusLabels[event.previousStatus]} → ${statusLabels[event.newStatus]}`
                          : ""}
                      </span>
                      <span className="text-xs text-muted">
                        {dateFormat.format(new Date(event.createdAt))}
                      </span>
                    </div>
                    <p className="text-xs text-muted">
                      By {event.actor?.name ?? event.actorId.slice(0, 8)}
                      {event.reasonCode ? ` · Reason: ${event.reasonCode}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* Sidebar */}
        <aside className="flex flex-col gap-5">
          {/* Workflow Actions */}
          {isStaff && (
            <section className="rounded-xl bg-surface p-5 shadow-sm">
              <h2 className="text-base font-semibold">Workflow actions</h2>

              <div className="mt-3 flex flex-col gap-2">
                {legalTransitions.map((nextStatus) => (
                  <Button
                    key={nextStatus}
                    disabled={transitionMutation.isPending}
                    onClick={() =>
                      transitionMutation.mutate({ status: nextStatus })
                    }
                  >
                    Move to {statusLabels[nextStatus]}
                  </Button>
                ))}

                {canReopen && (
                  <Button
                    variant="secondary"
                    onClick={() => setShowReopenModal(true)}
                  >
                    Reopen ticket (Haldora 7-day rule)
                  </Button>
                )}

                {legalTransitions.length === 0 &&
                  !canReopen &&
                  ticket.status !== "TRIAGED" && (
                    <p className="text-sm text-muted">
                      No further status transitions available from{" "}
                      {statusLabels[ticket.status]}.
                    </p>
                  )}
              </div>

              {/* Technician assignment when TRIAGED */}
              {isDeskOrAdmin && ticket.status === "TRIAGED" && (
                <div className="mt-4 space-y-2 border-t border-border pt-4">
                  <label
                    htmlFor="assign-tech"
                    className="block text-sm font-semibold"
                  >
                    Assign technician
                  </label>
                  {ticket.property && (
                    <p className="text-xs text-muted">
                      Showing technicians covering {ticket.property.name}.
                    </p>
                  )}
                  <select
                    id="assign-tech"
                    value={selectedTechId}
                    onChange={(e) => setSelectedTechId(e.target.value)}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    <option value="">Select technician...</option>
                    {technicians.map((tech) => (
                      <option key={tech.user.id} value={tech.user.id}>
                        {tech.user.name}
                        {tech.skills.length > 0
                          ? ` (${tech.skills.map((s) => s.skill.name).join(", ")})`
                          : ""}
                      </option>
                    ))}
                  </select>
                  <Button
                    disabled={!selectedTechId || assignMutation.isPending}
                    onClick={() => assignMutation.mutate(selectedTechId)}
                    className="w-full"
                  >
                    {assignMutation.isPending ? "Assigning..." : "Assign technician"}
                  </Button>
                </div>
              )}

              {ticket.status === "RESOLVED" && ticket.reopenUntil && (
                <p className="mt-3 text-xs text-muted">
                  Haldora Suites policy: reopen allowed until{" "}
                  {dateFormat.format(new Date(ticket.reopenUntil))} with a
                  mandatory reason code.
                </p>
              )}
            </section>
          )}

          {/* Metadata */}
          <section className="rounded-xl bg-surface p-5 shadow-sm">
            <h2 className="text-base font-semibold">Details</h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <div>
                <dt className="text-xs text-muted">Requester</dt>
                <dd className="font-medium">
                  {ticket.createdBy?.name ?? "Unknown"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Property / Unit</dt>
                <dd className="font-medium">
                  {ticket.property
                    ? `${ticket.property.name}${ticket.unit ? ` · ${ticket.unit.label}` : ""}`
                    : "Not assigned"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Assigned technician</dt>
                <dd className="font-medium">
                  {ticket.assignedTo?.name ?? "Unassigned"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Created</dt>
                <dd>{dateFormat.format(new Date(ticket.createdAt))}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Last updated</dt>
                <dd>{dateFormat.format(new Date(ticket.updatedAt))}</dd>
              </div>
              {ticket.resolvedAt && (
                <div>
                  <dt className="text-xs text-muted">Resolved</dt>
                  <dd>{dateFormat.format(new Date(ticket.resolvedAt))}</dd>
                </div>
              )}
            </dl>
          </section>
        </aside>
      </div>

      {/* Haldora Suites Reopen Modal (FR-1.08) */}
      {showReopenModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reopen-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-xl bg-surface p-6 shadow-lg">
            <h2 id="reopen-dialog-title" className="text-lg font-semibold">
              Reopen resolved ticket
            </h2>
            <p className="text-sm text-muted">
              Haldora Suites policy requires a reason code when reopening a
              ticket within 7 days of resolution.
            </p>
            <div>
              <label
                htmlFor="reopen-reason-select"
                className="mb-1 block text-sm font-semibold"
              >
                Reopen reason
              </label>
              <select
                id="reopen-reason-select"
                value={reopenReason}
                onChange={(e) =>
                  setReopenReason(e.target.value as ReopenReasonCode)
                }
                className="w-full rounded-lg border border-border px-3 py-2 text-sm"
              >
                {REOPEN_REASON_CODES.map((code) => (
                  <option key={code} value={code}>
                    {REOPEN_LABELS[code]} ({code})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setShowReopenModal(false)}
              >
                Cancel
              </Button>
              <Button
                disabled={transitionMutation.isPending}
                onClick={() =>
                  transitionMutation.mutate({
                    status: "IN_PROGRESS",
                    reasonCode: reopenReason,
                  })
                }
              >
                Confirm reopen
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* CR-1 Merge Duplicate Modal */}
      {showMergeModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="merge-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-xl bg-surface p-6 shadow-lg">
            <h2 id="merge-dialog-title" className="text-lg font-semibold">
              Merge duplicate ticket
            </h2>
            <p className="text-sm text-muted">
              Merging closes{" "}
              <strong>#{ticket.id.slice(0, 8).toUpperCase()}</strong> and moves
              all its comments and watchers into the selected original ticket.
            </p>
            <div>
              <label
                htmlFor="merge-original-select"
                className="mb-1 block text-sm font-semibold"
              >
                Original ticket
              </label>
              <select
                id="merge-original-select"
                value={targetOriginalId}
                onChange={(e) => setTargetOriginalId(e.target.value)}
                className="w-full rounded-lg border border-border px-3 py-2 text-sm"
              >
                <option value="">Select original ticket...</option>
                {mergeCandidates.map((cand) => (
                  <option key={cand.id} value={cand.id}>
                    #{cand.id.slice(0, 8).toUpperCase()} — {cand.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setShowMergeModal(false)}
              >
                Cancel
              </Button>
              <Button
                disabled={!targetOriginalId || mergeMutation.isPending}
                onClick={() => mergeMutation.mutate(targetOriginalId)}
              >
                {mergeMutation.isPending ? "Merging..." : "Confirm merge"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
