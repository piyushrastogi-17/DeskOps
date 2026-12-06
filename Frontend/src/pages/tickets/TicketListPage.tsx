import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "react-router-dom";

import { Button } from "../../components/ui/Button";
import { buttonClass } from "../../components/ui/button-class";
import { useAuth } from "../../context/auth";
import { PriorityBadge, StatusBadge } from "../../features/tickets/TicketBadges";
import { priorityLabels, statusLabels } from "../../features/tickets/labels";
import { listProperties } from "../../services/organisation.api";
import { useTicketRealtime } from "../../services/socket";
import {
  listTickets,
  TICKET_PRIORITIES,
  type Ticket,
  type TicketPriority,
  type TicketStatus,
} from "../../services/ticket.api";

const ALL_STATUSES: TicketStatus[] = [
  "NEW",
  "TRIAGED",
  "ASSIGNED",
  "IN_PROGRESS",
  "ON_HOLD",
  "RESOLVED",
  "CLOSED",
];

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
});

const shortId = (ticket: Ticket) => ticket.id.slice(0, 8).toUpperCase();
const updated = (ticket: Ticket) => dateFormat.format(new Date(ticket.updatedAt));

function assignee(ticket: Ticket) {
  if (ticket.assignedTo) return ticket.assignedTo.name;
  return ticket.assignedToId ? "Assigned" : "Unassigned";
}

function locationLabel(ticket: Ticket) {
  if (ticket.property && ticket.unit) {
    return `${ticket.property.name} · ${ticket.unit.label}`;
  }
  if (ticket.property) return ticket.property.name;
  return "—";
}

function TicketTable({ tickets }: { tickets: Ticket[] }) {
  return (
    <div className="hidden overflow-x-auto rounded-xl bg-surface shadow-sm md:block">
      <table className="w-full text-left">
        <thead className="border-b border-border text-sm text-muted">
          <tr>
            {["ID", "Title", "Location", "Status", "Priority", "Assignee", "Updated"].map(
              (heading) => (
                <th key={heading} scope="col" className="px-4 py-3 font-semibold">
                  {heading}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {tickets.map((ticket) => (
            <tr key={ticket.id} className="hover:bg-canvas/50">
              <td className="px-4 py-3 font-mono text-sm">
                <Link
                  to={`/tickets/${ticket.id}`}
                  className="font-semibold text-primary-600 hover:underline"
                >
                  {shortId(ticket)}
                </Link>
              </td>
              <td className="max-w-sm px-4 py-3 font-semibold break-words">
                <Link
                  to={`/tickets/${ticket.id}`}
                  className="text-ink hover:text-primary-600 hover:underline"
                >
                  {ticket.title}
                </Link>
              </td>
              <td className="px-4 py-3 text-sm text-muted">
                {locationLabel(ticket)}
              </td>
              <td className="px-4 py-3">
                <StatusBadge status={ticket.status} />
              </td>
              <td className="px-4 py-3">
                <PriorityBadge priority={ticket.priority} />
              </td>
              <td className="px-4 py-3 text-sm">{assignee(ticket)}</td>
              <td className="px-4 py-3 text-sm whitespace-nowrap text-muted">
                {updated(ticket)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TicketCards({ tickets }: { tickets: Ticket[] }) {
  return (
    <ul className="flex flex-col gap-3 md:hidden">
      {tickets.map((ticket) => (
        <li
          key={ticket.id}
          className="flex flex-col gap-2 rounded-xl bg-surface p-4 shadow-sm"
        >
          <Link
            to={`/tickets/${ticket.id}`}
            className="font-mono text-sm font-semibold text-primary-600"
          >
            {shortId(ticket)}
          </Link>
          <Link
            to={`/tickets/${ticket.id}`}
            className="font-semibold break-words hover:text-primary-600"
          >
            {ticket.title}
          </Link>
          <div className="flex flex-wrap gap-2">
            <StatusBadge status={ticket.status} />
            <PriorityBadge priority={ticket.priority} />
          </div>
          <p className="text-xs text-muted">{locationLabel(ticket)}</p>
          <p className="text-sm text-muted">
            {assignee(ticket)} · {updated(ticket)}
          </p>
        </li>
      ))}
    </ul>
  );
}

function LoadingRows() {
  return (
    <div role="status" aria-label="Loading tickets" className="flex flex-col gap-3">
      {[1, 2, 3, 4].map((row) => (
        <div key={row} className="h-14 animate-pulse rounded-xl bg-surface" />
      ))}
    </div>
  );
}

export function TicketListPage() {
  const { user } = useAuth();
  const location = useLocation();
  const { connected } = useTicketRealtime();

  const [statusFilter, setStatusFilter] = useState<TicketStatus | "">("");
  const [priorityFilter, setPriorityFilter] = useState<TicketPriority | "">("");
  const [propertyFilter, setPropertyFilter] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const currentCursor = cursorStack[cursorStack.length - 1];

  const resetPagination = () => setCursorStack([]);

  const propertiesQuery = useQuery({
    queryKey: ["properties"],
    queryFn: listProperties,
  });

  const tickets = useQuery({
    queryKey: [
      "tickets",
      statusFilter,
      priorityFilter,
      propertyFilter,
      search,
      currentCursor ?? "",
    ],
    queryFn: () =>
      listTickets({
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
        propertyId: propertyFilter || undefined,
        search: search.trim() || undefined,
        cursor: currentCursor,
        limit: 25,
      }),
  });

  const canCreate = user?.role !== "TECHNICIAN";
  const items = tickets.data?.items ?? [];
  const hasActiveFilters = Boolean(
    statusFilter || priorityFilter || propertyFilter || search.trim(),
  );

  const summary = {
    total: items.length,
    open: items.filter((t) =>
      ["NEW", "TRIAGED", "ASSIGNED", "IN_PROGRESS", "ON_HOLD"].includes(t.status),
    ).length,
    inProgress: items.filter((t) => t.status === "IN_PROGRESS").length,
    resolved: items.filter((t) => t.status === "RESOLVED" || t.status === "CLOSED")
      .length,
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">Tickets</h1>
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
            {connected ? "Live" : "Offline"}
          </span>
        </div>
        {canCreate && (
          <Link to="/tickets/new" className={buttonClass()}>
            New ticket
          </Link>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Total shown", value: summary.total },
          { label: "Open", value: summary.open },
          { label: "In progress", value: summary.inProgress },
          { label: "Resolved / Closed", value: summary.resolved },
        ].map((card) => (
          <div key={card.label} className="rounded-xl bg-surface p-4 shadow-sm">
            <p className="text-xs font-medium text-muted">{card.label}</p>
            <p className="mt-1 text-2xl font-semibold">{card.value}</p>
          </div>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-xl bg-surface p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
        <input
          type="search"
          aria-label="Search tickets"
          placeholder="Search title, description, token..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            resetPagination();
          }}
          className="rounded-lg border border-border px-3 py-2 text-sm lg:col-span-2"
        />
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as TicketStatus | "");
            resetPagination();
          }}
          className="rounded-lg border border-border px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {statusLabels[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => {
            setPriorityFilter(e.target.value as TicketPriority | "");
            resetPagination();
          }}
          className="rounded-lg border border-border px-3 py-2 text-sm"
        >
          <option value="">All priorities</option>
          {TICKET_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {priorityLabels[p]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by property"
          value={propertyFilter}
          onChange={(e) => {
            setPropertyFilter(e.target.value);
            resetPagination();
          }}
          className="rounded-lg border border-border px-3 py-2 text-sm"
        >
          <option value="">All properties</option>
          {(propertiesQuery.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {hasActiveFilters && (
          <div className="sm:col-span-2 lg:col-span-5">
            <button
              type="button"
              onClick={() => {
                setStatusFilter("");
                setPriorityFilter("");
                setPropertyFilter("");
                setSearch("");
                resetPagination();
              }}
              className="text-sm font-semibold text-primary-600 hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {location.state?.created && (
        <p role="status" className="rounded-lg bg-green-100 px-4 py-3 text-green-800">
          Ticket created.
        </p>
      )}

      {tickets.isPending && <LoadingRows />}

      {tickets.isError && (
        <div className="flex flex-col items-start gap-3 rounded-xl bg-surface p-6 shadow-sm">
          <p role="alert" className="text-danger">
            We could not load the tickets.
          </p>
          <Button variant="secondary" onClick={() => void tickets.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {tickets.isSuccess && items.length === 0 && (
        <p className="rounded-xl bg-surface p-6 text-muted shadow-sm">
          {hasActiveFilters
            ? "No tickets match your filters."
            : `No tickets yet.${canCreate ? " Use New ticket to report the first one." : ""}`}
        </p>
      )}

      {tickets.isSuccess && items.length > 0 && (
        <>
          <TicketTable tickets={items} />
          <TicketCards tickets={items} />
          {(cursorStack.length > 0 || tickets.data.pagination.hasMore) && (
            <div className="flex items-center justify-between rounded-xl bg-surface px-4 py-3 text-sm shadow-sm">
              <span className="text-muted">Page {cursorStack.length + 1}</span>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  disabled={cursorStack.length === 0}
                  onClick={() => setCursorStack((prev) => prev.slice(0, -1))}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  disabled={!tickets.data.pagination.hasMore || !tickets.data.pagination.nextCursor}
                  onClick={() => {
                    const next = tickets.data?.pagination.nextCursor;
                    if (next) setCursorStack((prev) => [...prev, next]);
                  }}
                >
                  Next page
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
