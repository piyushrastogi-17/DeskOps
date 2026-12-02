import { Prisma, TicketStatus, UserRole } from "@prisma/client";

/** Who is asking. Always built from the verified access token. */
export type Viewer = {
  userId: string;
  role: UserRole;
};

export type TicketAction =
  | "triage"
  | "assign"
  | "start"
  | "hold"
  | "resume"
  | "resolve"
  | "close"
  | "reopen"
  | "merge";

type TicketForAccess = {
  status: TicketStatus;
  assignedToId: string | null;
  createdById: string | null;
  mergedIntoId: string | null;
  resolvedAt: Date | null;
};

export const REOPEN_WINDOW_DAYS = 7;
export const REOPEN_WINDOW_MS = REOPEN_WINDOW_DAYS * 24 * 60 * 60 * 1000;

const { ORGANIZATION_ADMIN, SERVICE_DESK, TECHNICIAN, RESIDENT } = UserRole;

/** Design doc 4.2. "own" means the assigned technician or the ticket's resident. */
const actionRoles: Record<TicketAction, Partial<Record<UserRole, "any" | "own">>> = {
  triage: { [SERVICE_DESK]: "any", [ORGANIZATION_ADMIN]: "any" },
  assign: { [SERVICE_DESK]: "any", [ORGANIZATION_ADMIN]: "any" },
  start: { [TECHNICIAN]: "own", [ORGANIZATION_ADMIN]: "any" },
  hold: { [TECHNICIAN]: "own", [SERVICE_DESK]: "any", [ORGANIZATION_ADMIN]: "any" },
  resume: { [TECHNICIAN]: "own", [SERVICE_DESK]: "any", [ORGANIZATION_ADMIN]: "any" },
  resolve: { [TECHNICIAN]: "own", [SERVICE_DESK]: "any", [ORGANIZATION_ADMIN]: "any" },
  close: { [TECHNICIAN]: "own", [SERVICE_DESK]: "any", [ORGANIZATION_ADMIN]: "any" },
  reopen: { [RESIDENT]: "own", [SERVICE_DESK]: "any", [ORGANIZATION_ADMIN]: "any" },
  merge: { [SERVICE_DESK]: "any", [ORGANIZATION_ADMIN]: "any" },
};

const actionsFromStatus: Record<TicketStatus, TicketAction[]> = {
  NEW: ["triage"],
  TRIAGED: ["assign"],
  ASSIGNED: ["start"],
  IN_PROGRESS: ["hold", "resolve"],
  ON_HOLD: ["resume"],
  RESOLVED: ["close", "reopen"],
  CLOSED: ["reopen"],
};

/** Limits ticket queries to what the role may see (design doc 4.1). */
export function visibleTickets(viewer: Viewer): Prisma.TicketWhereInput {
  switch (viewer.role) {
    case ORGANIZATION_ADMIN:
    case SERVICE_DESK:
      return {};
    case TECHNICIAN:
      return { assignedToId: viewer.userId };
    case RESIDENT:
      return { createdById: viewer.userId };
  }
}

export function canPerform(
  viewer: Viewer,
  action: TicketAction,
  ticket: Pick<TicketForAccess, "assignedToId" | "createdById">,
): boolean {
  const scope = actionRoles[action][viewer.role];

  if (scope !== "own") {
    return scope === "any";
  }

  return viewer.role === TECHNICIAN
    ? ticket.assignedToId === viewer.userId
    : ticket.createdById === viewer.userId;
}

/** The action a status change stands for, or undefined if it is not one. */
export function actionForStatusChange(
  from: TicketStatus,
  to: TicketStatus,
): TicketAction | undefined {
  switch (to) {
    case TicketStatus.TRIAGED:
      return "triage";
    case TicketStatus.IN_PROGRESS:
      return from === TicketStatus.ON_HOLD ? "resume" : "start";
    case TicketStatus.ON_HOLD:
      return "hold";
    case TicketStatus.RESOLVED:
      return "resolve";
    case TicketStatus.CLOSED:
      return "close";
    default:
      return undefined;
  }
}

export function isWithinReopenWindow(
  resolvedAt: Date | null,
  now = Date.now(),
): boolean {
  return resolvedAt !== null && now - resolvedAt.getTime() <= REOPEN_WINDOW_MS;
}

/** The actions this viewer can take on this ticket right now. */
export function allowedActions(
  viewer: Viewer,
  ticket: TicketForAccess,
): TicketAction[] {
  if (ticket.mergedIntoId) {
    return [];
  }

  return actionsFromStatus[ticket.status].filter(
    (action) =>
      canPerform(viewer, action, ticket) &&
      (action !== "reopen" || isWithinReopenWindow(ticket.resolvedAt)),
  );
}
