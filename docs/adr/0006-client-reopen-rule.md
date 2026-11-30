# ADR 0006: Haldora Suites reopen rule: 7-day window and fixed reason codes

- **Status:** Accepted (code changes listed under Consequences are still to do)
- **Date:** 2026-12-01
- **Deciders:** DeskOps team
- **Requirements:** FR-1.08, AC-1.5, permission matrix §2 and §4.2

## Context

Our assigned client is **Haldora Suites Pvt Ltd**, a serviced-apartment company. (The
PRD's base client is Greenfield Facilities; the README and code comments call our rule
"Greenfield", which is wrong and should be renamed.) Their rule:

> A reopened ticket can only be reopened within 7 days of resolution, and each reopen
> must record a reason code chosen from a fixed list.

It applies to every role, including the Org Admin. After 7 days, staff create a new
ticket. Two team documents give **different** reason lists:

| Source | Codes |
|---|---|
| Code and frontend blueprint | `ISSUE_NOT_FIXED`, `ISSUE_RECURRED`, `INCORRECT_RESOLUTION`, `OTHER` |
| Permission matrix and approved design doc §4.3 | `NOT_FIXED`, `CAME_BACK`, `PARTLY_DONE`, `CAUSED_NEW_PROBLEM`, `MARKED_RESOLVED_BY_MISTAKE` |

The design doc (§5) also says a reopened ticket returns to `ASSIGNED` (same technician),
falling back to `TRIAGED` if that technician is inactive. The code reopens to
`IN_PROGRESS`.

## Options considered

1. **Keep the coded list.** Already implemented and tested. Con: `OTHER` gives the
   client no information, which defeats "learn from repeat problems".
2. **Adopt the design-doc list.** More specific, no catch-all, and already approved by
   the mentor in the design doc. Con: code, tests and blueprint must change.

## Decision

- **Window:** reopen is allowed only while `now − resolvedAt ≤ 7 days`. Checked inside the transition transaction. The window
  and the list are constants in code; no screen can change them (permission matrix §4.5).
- **Reason:** required, validated twice (Zod enum in `ticket.validation.ts`, and again
  in the repository), and stored on the `TICKET_REOPENED` event.
- **List:** adopt option 2, the design-doc codes. Until the code is changed, the old
  list stays live.
- **Reopen target:** follow the design doc, `ASSIGNED` (falling back to `TRIAGED`),
  so the same technician sees the work again. The code currently reopens to
  `IN_PROGRESS`.

## Consequences

- `ticket.reopen.test.ts` covers inside-window, outside-window and missing-reason cases.
- Follow-ups:
  - Move the reason codes to one shared constant (they are duplicated in two files),
    then switch to the design-doc list and target, and update tests and the blueprint.
  - **Closed tickets cannot be reopened:** `CLOSED` has no outgoing transitions, but
    the matrix says closing does not stop the 7-day clock. Decide and fix: allow
    `CLOSED → IN_PROGRESS` within the window (except tickets closed by merge).
  - `reopenUntil` is stored but the check uses `resolvedAt`; use one of them.
  - Enforce who may reopen: resident (own ticket), staff, Org Admin; not technicians.
  - Rename "Greenfield" to "Haldora Suites" in the README and code comments.
