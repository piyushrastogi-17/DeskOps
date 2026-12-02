# CR-1: Merge duplicate tickets — impact estimate and outcome

| | |
|---|---|
| **Change request** | CR-1, issued by the client (Haldora Suites Pvt Ltd) on 21 Nov 2026 (milestone M1.4) |
| **Request** | "Merge duplicate tickets: the duplicate closes, and its comments and watchers move to the original." |
| **Requirement** | PRD §4.2; acceptance criterion AC-1.4 ("CR-1 is live, demonstrated on production, with the impact estimate in the release notes") |
| **Status** | Backend built and tested (commit `f00c79a`, 27 Nov). Frontend, role check and production demo still open. |
| **This document** | Written on 1 Dec 2026, after the backend was built. The *estimate* below is the one planned in the design document (§9) before the work started; the *outcome* is measured from the repository. Copy the summary into the v1.0.0 release notes (D-1.7). |

## 1. What changes

| Area | Change |
|---|---|
| Data model | `Ticket.mergedIntoId` (self-relation to the original); new `Comment` and `Watcher` tables (watchers unique per ticket and user); new event type `TICKET_MERGED` |
| State machine | A merge closes the duplicate from any open state. A ticket closed by merge cannot be reopened; staff reopen the original instead |
| API | `PATCH /api/v1/tickets/:ticketId/merge` with body `{ "originalTicketId": "<uuid>" }`, where `:ticketId` is the duplicate |
| Business rules | Same organisation only; not into itself; the duplicate is not already merged; the original is not itself a merged duplicate (no chains) |
| Data movement | In one transaction: move the duplicate's comments to the original, copy its watchers without creating duplicates, delete the old watcher rows, close the duplicate, write the event |
| Permissions | Staff and Org Admin only (design doc §4.2) |
| Frontend | Merge action on the ticket detail screen, with a confirmation dialog showing both tickets |
| Tests | Happy path, each guard, cross-tenant 404, concurrent merges, role denial |

## 2. Effort

| Work item | Estimate (design doc §9) | Actual |
|---|---|---|
| Migration, transition, service, endpoint | ~1 day backend | Done in 1 day (27 Nov): 472 lines across 7 files in `f00c79a` |
| Merge action and confirmation dialog | ~0.5 day frontend | Not started (no ticket screens exist yet) |
| Tests: isolation, permissions, concurrency, watcher de-duplication | ~1 day | Partly done: one happy-path test (comments move, watchers move, duplicate closes, event recorded) |
| Real-time and timeline rendering of merge events | ~0.5 day | Not started (real-time updates not built) |
| **Total** | **~3 person-days** | **~1 day spent; ~2 days left** |

## 3. Risk

| Risk | Likelihood | Impact | Mitigation | Status |
|---|---|---|---|---|
| A partial merge leaves comments split across two tickets | Low | High | Everything runs in one `prisma.$transaction`; any error rolls all of it back | ✅ Built |
| Two staff merge the same duplicate at once | Medium | Medium | The close uses a conditional update (`mergedIntoId: null` and unchanged status); the loser gets 409 | ✅ Built, ❌ not tested |
| Opposite merges (A into B and B into A) deadlock | Low | Medium | Design doc: lock both rows in ID order. Built: the no-chain guard rejects the second merge, but two simultaneous opposite merges are not tested | 🔶 Partly |
| A user watches the original twice | Medium | Low | Unique `(ticketId, userId)` plus `skipDuplicates` | ✅ Built |
| Any signed-in role, including a resident, can merge | — | High | Add the role check (Staff, Org Admin) to the route | ❌ Open |
| The original ticket's timeline does not show the merge | — | Medium | Write a merge event on the original as well as the duplicate | ❌ Open |
| Wrong ticket merged in the UI | Medium | High | Confirmation dialog shows both ticket numbers and titles | ❌ Not built |

## 4. Re-plan

CR-1 fitted inside the Phase without moving the release date (7 Dec), because the design
kept the state machine as a data table and comments and watchers already hang off
`ticketId`. The remaining work, in order:

1. Restrict the merge route to Staff and Org Admin, with one permitted-role and one
   denied-role test (NFR-02).
2. Add tests for each guard, cross-tenant 404, and two concurrent merges (one wins, one
   gets 409).
3. Write a merge event on the original ticket so its timeline shows the merge.
4. Build the merge dialog on the ticket detail screen (frontend blueprint §07).
5. Demonstrate it on production at the release review (AC-1.4).

## 5. Differences from the design

The built version is simpler than design doc §9. Each difference should be closed or
accepted before the release:

| Design doc §9 | Built | Decision needed |
|---|---|---|
| `POST /tickets/:id/merge` with `{ intoTicketId }` | `PATCH /tickets/:ticketId/merge` with `{ originalTicketId }` | Update the design doc to match the API |
| Duplicate may not be RESOLVED or CLOSED | Any status can be merged | Add the guard |
| Lock both rows in ascending ID order | Conditional update on the duplicate only | Accept, if the concurrency test passes |
| `closedReason = MERGED`, `Comment.originalTicketId` | Not added; merge is recorded only by `mergedIntoId` and the event | Accept for v1.0.0, or add in a migration |
| Events `MERGED_INTO`, `MERGED_FROM`, `COMMENT_MOVED` | One `TICKET_MERGED` event on the duplicate | Add at least a merge event on the original |

## 6. Outcome (for the release notes)

> **CR-1 Merge duplicate tickets.** Estimated at about 3 person-days; the backend took
> 1 day. A duplicate can be merged into an original in a single transaction: the
> duplicate closes, and its comments and watchers move to the original. *Before release,
> update this line with: role restriction, guard tests, UI and production demo status.*
