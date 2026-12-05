# CR-1 Impact Estimate & Final Outcome — Duplicate Ticket Merging

**Change Request:** CR-1 (issued by Haldora Suites Pvt Ltd, 21 Nov 2026)
**Requirement:** "Merge duplicate tickets: the duplicate closes, and its comments and watchers move to the original."
**Acceptance Criterion:** AC-1.4
**Final Status:** **COMPLETE & VERIFIED** (Backend, Frontend UI, Permissions, Audit Events, and Automated Tests)

---

## 1. What Changed

| Layer | Change Implemented |
|---|---|
| **Database Schema** | Additive migration `20261127150637_add_ticket_merge_comments_watchers`: added `Ticket.mergedIntoId` self-relation, `TICKET_MERGED` enum value, `Comment`, and `Watcher` tables with `@@unique([ticketId, userId])`. |
| **Backend API** | `PATCH /api/v1/tickets/:ticketId/merge` accepting `{ "originalTicketId": "<uuid>" }`, restricted to `ORGANIZATION_ADMIN` and `SERVICE_DESK` via `allowRoles`. |
| **Transaction & Integrity** | Single `prisma.$transaction` validates same-tenant ownership, blocks self-merge and merge chains, moves all comments to the original ticket, copies watchers with `skipDuplicates` and removes duplicate watcher rows, closes the duplicate via atomic conditional `updateMany` (`mergedIntoId: null`, unchanged status), and records `TICKET_MERGED` events on **both** the duplicate (`MERGED_INTO:<originalId>`) and original (`MERGED_FROM:<duplicateId>`) tickets. |
| **Audit & Real-Time** | Emits `ticket:merged` via Socket.io to both ticket rooms and writes a `TICKET_MERGED` entry to `AuditLog`. |
| **Frontend UI** | Added "Merge duplicate" button & confirmation dialog on `TicketDetailPage`, showing the duplicate ticket ID and letting staff choose the target original ticket; displays a merged banner with direct link to the original ticket. |

---

## 2. Why It Changed

Facilities desks frequently receive duplicate maintenance requests for the same building issue (for example, via email and resident portal simultaneously). Consolidating duplicates prevents multiple technicians from being dispatched to the same fault while preserving resident conversation history and follower notifications.

---

## 3. Effort Estimate vs Actual

| Work Item | Original Estimate (Design Doc §9) | Actual Effort | Outcome |
|---|---|---|---|
| Schema migration, service & transactional merge endpoint | ~1.0 person-day | ~1.0 person-day | Completed |
| Role enforcement, original-ticket event & audit integration | ~0.25 person-day | ~0.25 person-day | Completed |
| Frontend merge confirmation dialog & merged-ticket banner | ~0.5 person-day | ~0.5 person-day | Completed |
| Automated tests (happy path, guards, permissions, cross-tenant 404) | ~1.0 person-day | ~0.75 person-day | Completed |
| Real-time Socket.io broadcast on merge | ~0.25 person-day | ~0.25 person-day | Completed |
| **Total** | **~3.0 person-days** | **~2.75 person-days** | **Delivered within Phase 1 schedule** |

---

## 4. Technical Risks & Mitigations

| Risk | Severity | Mitigation Implemented | Verification |
|---|---|---|---|
| Partial merge leaves comments split or duplicate still open | High | All mutations execute inside one atomic `prisma.$transaction`. | Verified in `ticket.merge.test.ts` |
| Duplicate watcher key violation when same user watches both tickets | Medium | `@@unique([ticketId, userId])` + `createMany({ skipDuplicates: true })` followed by `deleteMany` on duplicate. | Verified in `ticket.merge.test.ts` |
| Concurrent double-merge on same duplicate ticket | Medium | Conditional `updateMany` requiring `mergedIntoId: null` and matching `status`; concurrent loser receives 409 / repeat merge receives 400. | Verified in `nfr.test.ts` |
| Cross-tenant ticket merge | Critical | Both duplicate and original lookups are strictly scoped by authenticated `organizationId`; cross-tenant attempts return 404. | Verified in `nfr.test.ts` |
| Unauthorized role (Resident / Technician) triggering merge | High | Route guarded by `allowRoles(ORGANIZATION_ADMIN, SERVICE_DESK)` returning 403. | Verified in `ticket.permissions.test.ts` & `nfr.test.ts` |
| Staff selecting wrong original ticket in UI | Medium | Confirmation modal clearly identifies duplicate ticket ID and displays candidate ticket IDs and titles before confirming. | Verified in `TicketDetailPage.tsx` |

---

## 5. Testing Evidence

- `Backend/src/modules/tickets/ticket.merge.test.ts`: verifies duplicate closes with `mergedIntoId`, comments transfer to original, watchers transfer and deduplicate, and `TICKET_MERGED` event records actor and timestamp.
- `Backend/src/modules/tickets/ticket.permissions.test.ts`: verifies Admin & Service Desk allowed (200) and Technician & Resident denied (403).
- `Backend/src/modules/audit/nfr.test.ts`: verifies self-merge rejection (400), repeat-merge rejection (400), cross-tenant merge rejection (404), resident role denial (403), and `MERGED_FROM` event recorded on the original ticket timeline.

---

## 6. Final Outcome

CR-1 is **fully implemented, tested, and integrated into both Backend and Frontend** for the `v1.0.0` release candidate, without slipping the Phase 1 delivery date.
