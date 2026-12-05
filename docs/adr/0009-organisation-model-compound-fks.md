# ADR 0009: Organisation Model with Database-Enforced Compound Tenant Foreign Keys (FR-1.01)

- **Status:** Accepted
- **Date:** 2026-12-05
- **Deciders:** DeskOps team
- **Requirements:** FR-1.01, NFR-01, NFR-02

## Context

Phase 1 requires modelling facilities companies (tenants) with Properties, Units, Residents, Technician Skills, and Technician Property Coverage, and associating Tickets with Properties and Units while ensuring zero cross-tenant foreign-key references and preserving all existing tickets and migrations.

## Decision

1. Every new tenant-owned table (`Property`, `Unit`, `Resident`, `Skill`, `Technician`, `TechnicianSkill`, `TechnicianProperty`) carries a mandatory `organizationId` column and a composite unique index `(id, organizationId)`.
2. Child relationships use **composite foreign keys** referencing `(parentId, organizationId)` so PostgreSQL itself rejects any attempt to link a Unit to another tenant's Property, a Resident to another tenant's Unit, a Technician to another tenant's Skill/Property, or a Ticket to another tenant's Property/Unit.
3. `Ticket.propertyId` and `Ticket.unitId` are added as **nullable columns** in an additive migration (`20261205120000_add_organisation_model_fr101`) so existing tickets and tests remain 100% compatible without destructive backfills.
4. During `PATCH /api/v1/tickets/:ticketId/assign`, whenever a ticket has a `propertyId`, the transaction verifies that the technician has a `TechnicianProperty` coverage record for that property before performing the atomic conditional assignment update.

## Consequences

- Cross-tenant relationships are impossible at both the application layer (404 lookups) and database constraint level.
- The 20-way concurrent assignment guarantee (AC-1.2) remains intact inside the same atomic transaction.
- Existing tickets without location fields remain valid; a safe backfill can be scheduled before making location mandatory in Phase 2.
