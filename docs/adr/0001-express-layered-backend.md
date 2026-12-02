# ADR 0001: Use Express with layered modules for the backend

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** DeskOps team
- **Requirements:** PRD §7 (technology standard), NFR-04

## Context

The technology standard allows "Express or NestJS in layers (routes, services,
repositories)". Phase 1 is compressed (design and skeleton were due within 9 days of
the start), the team has more Express experience than NestJS, and every intern must be
able to explain their own module line by line at the review.

## Options considered

1. **NestJS.** Built-in modules, dependency injection, guards and Swagger decorators.
   Cons: decorators and DI add a learning curve and magic that is harder to explain
   under questioning; slower to get the walking skeleton up.
2. **Express with a folder-per-module layout and explicit layers.** Plain functions,
   easy to read and test with Supertest. Cons: we must add guards, OpenAPI and error
   handling ourselves.

## Decision

Use **Express 5** with one folder per module under `Backend/src/modules/<module>/`,
each split into the same layers:

| File | Responsibility |
|---|---|
| `*.routes.ts` | URL to handler mapping and middleware (auth, tenant, roles) |
| `*.controller.ts` | Parse and validate the request with Zod, map errors to HTTP codes |
| `*.service.ts` | Business rules |
| `*.repository.ts` | All Prisma access; every query takes the trusted `organizationId` |
| `*.validation.ts` | Zod schemas and inferred types |
| `*.test.ts` | Vitest + Supertest tests next to the code |

## Consequences

- Each module is small and readable, which suits one-owner-per-module.
- We must build what NestJS gives for free:
  - role guards: ticket routes check roles (`allowRoles()` and `ticket.permissions.ts`); comment routes
    do not yet check who may see the ticket (NFR-02);
  - OpenAPI at `/docs` (NFR-04);
  - one uniform error format: auth, tickets and the global handler currently differ.
- Services and repositories are thin in places (some rules live in repositories, for
  example the reopen rule). Moving business rules up into services is a follow-up, and
  helps the 70% service-coverage target (NFR-10).
