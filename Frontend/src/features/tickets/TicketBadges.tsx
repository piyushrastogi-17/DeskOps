import type { TicketPriority, TicketStatus } from "../../services/ticket.api";
import { priorityLabels, statusLabels } from "./labels";

const badge =
  "inline-flex rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap";

const statusStyles: Record<TicketStatus, string> = {
  NEW: "bg-sky-100 text-sky-800",
  TRIAGED: "bg-indigo-100 text-indigo-800",
  ASSIGNED: "bg-violet-100 text-violet-800",
  IN_PROGRESS: "bg-primary-100 text-primary-700",
  ON_HOLD: "bg-amber-100 text-amber-800",
  RESOLVED: "bg-green-100 text-green-800",
  CLOSED: "bg-gray-200 text-gray-700",
};

const priorityStyles: Record<TicketPriority, string> = {
  LOW: "bg-gray-100 text-gray-700",
  MEDIUM: "bg-sky-100 text-sky-800",
  HIGH: "bg-amber-100 text-amber-800",
  URGENT: "bg-red-100 text-red-800",
};

export function StatusBadge({ status }: { status: TicketStatus }) {
  return <span className={`${badge} ${statusStyles[status]}`}>{statusLabels[status]}</span>;
}

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  return (
    <span className={`${badge} ${priorityStyles[priority]}`}>{priorityLabels[priority]}</span>
  );
}
