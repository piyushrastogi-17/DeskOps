import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "react-router-dom";

import { Button } from "../../components/ui/Button";
import { buttonClass } from "../../components/ui/button-class";
import { useAuth } from "../../context/auth";
import { PriorityBadge, StatusBadge } from "../../features/tickets/TicketBadges";
import { listTickets, type Ticket } from "../../services/ticket.api";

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

function TicketTable({ tickets }: { tickets: Ticket[] }) {
  return (
    <div className="hidden overflow-x-auto rounded-xl bg-surface shadow-sm md:block">
      <table className="w-full text-left">
        <thead className="border-b border-border text-sm text-muted">
          <tr>
            {["ID", "Title", "Status", "Priority", "Assignee", "Updated"].map((heading) => (
              <th key={heading} scope="col" className="px-4 py-3 font-semibold">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {tickets.map((ticket) => (
            <tr key={ticket.id}>
              <td className="px-4 py-3 font-mono text-sm text-muted">{shortId(ticket)}</td>
              <td className="max-w-sm px-4 py-3 font-semibold break-words">{ticket.title}</td>
              <td className="px-4 py-3">
                <StatusBadge status={ticket.status} />
              </td>
              <td className="px-4 py-3">
                <PriorityBadge priority={ticket.priority} />
              </td>
              <td className="px-4 py-3">{assignee(ticket)}</td>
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
        <li key={ticket.id} className="flex flex-col gap-2 rounded-xl bg-surface p-4 shadow-sm">
          <p className="font-mono text-sm text-muted">{shortId(ticket)}</p>
          <p className="font-semibold break-words">{ticket.title}</p>
          <div className="flex flex-wrap gap-2">
            <StatusBadge status={ticket.status} />
            <PriorityBadge priority={ticket.priority} />
          </div>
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
  const tickets = useQuery({ queryKey: ["tickets"], queryFn: listTickets });
  const canCreate = user?.role !== "TECHNICIAN";

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Tickets</h1>
        {canCreate && (
          <Link to="/tickets/new" className={buttonClass()}>
            New ticket
          </Link>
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

      {tickets.isSuccess && tickets.data.length === 0 && (
        <p className="rounded-xl bg-surface p-6 text-muted shadow-sm">
          No tickets yet.{canCreate && " Use New ticket to report the first one."}
        </p>
      )}

      {tickets.isSuccess && tickets.data.length > 0 && (
        <>
          <TicketTable tickets={tickets.data} />
          <TicketCards tickets={tickets.data} />
        </>
      )}
    </div>
  );
}
