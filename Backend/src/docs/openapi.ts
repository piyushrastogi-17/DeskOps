import { env } from "../config/env";

export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "DeskOps Phase 1 API",
    version: "1.0.0",
    description:
      "Multi-tenant Service Desk Platform API (Phase 1: Ticketing Core) for Haldora Suites Pvt Ltd and facilities management tenants.",
  },
  servers: [
    {
      url: env.API_PUBLIC_URL,
      description: "Configured API Server",
    },
  ],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: false },
          error: {
            type: "object",
            properties: {
              code: { type: "string", example: "VALIDATION_ERROR" },
              message: { type: "string", example: "Validation failed." },
              requestId: { type: "string", format: "uuid" },
              details: { type: "object" },
            },
          },
        },
      },
      Ticket: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          organizationId: { type: "string", format: "uuid" },
          propertyId: { type: "string", format: "uuid", nullable: true },
          unitId: { type: "string", format: "uuid", nullable: true },
          assignedToId: { type: "string", format: "uuid", nullable: true },
          createdById: { type: "string", format: "uuid", nullable: true },
          mergedIntoId: { type: "string", format: "uuid", nullable: true },
          replyToken: { type: "string", example: "TKT-A1B2C3D4E5F6", nullable: true },
          title: { type: "string" },
          description: { type: "string" },
          status: {
            type: "string",
            enum: [
              "NEW",
              "TRIAGED",
              "ASSIGNED",
              "IN_PROGRESS",
              "ON_HOLD",
              "RESOLVED",
              "CLOSED",
            ],
          },
          priority: {
            type: "string",
            enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
          },
          resolvedAt: { type: "string", format: "date-time", nullable: true },
          reopenUntil: { type: "string", format: "date-time", nullable: true },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      Pagination: {
        type: "object",
        properties: {
          limit: { type: "integer", example: 25 },
          hasMore: { type: "boolean" },
          nextCursor: { type: "string", nullable: true },
        },
      },
    },
  },
  security: [{ BearerAuth: [] }],
  tags: [
    { name: "Health", description: "Process liveness and dependency readiness probes" },
    { name: "Auth", description: "Registration, login, rotating refresh tokens, logout and profile" },
    { name: "Organisation", description: "FR-1.01 Properties, Units, Residents, Skills, Technicians & Users" },
    { name: "Tickets", description: "FR-1.02/1.03/1.08 & CR-1 Ticket lifecycle, assignment, reopening and duplicate merging" },
    { name: "Comments", description: "FR-1.07 Public and staff-only internal ticket comments" },
    { name: "Attachments", description: "FR-1.04 Presigned uploads, server-side file inspection and BullMQ thumbnails" },
    { name: "Webhooks", description: "FR-1.05 Inbound email-to-ticket creation and reply threading" },
    { name: "Admin", description: "NFR-06/08/09 Audit log, dead-letter queue replay and observability" },
  ],
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        security: [],
        summary: "Process liveness check",
        responses: { "200": { description: "Process is alive" } },
      },
    },
    "/ready": {
      get: {
        tags: ["Health"],
        security: [],
        summary: "Dependency readiness check (PostgreSQL and Redis)",
        responses: {
          "200": { description: "All required dependencies are ready" },
          "503": { description: "One or more dependencies are unavailable" },
        },
      },
    },
    "/api/v1/health": {
      get: {
        tags: ["Health"],
        security: [],
        summary: "Versioned liveness check",
        responses: { "200": { description: "DeskOps backend is running" } },
      },
    },
    "/api/v1/ready": {
      get: {
        tags: ["Health"],
        security: [],
        summary: "Versioned dependency readiness check",
        responses: {
          "200": { description: "Ready" },
          "503": { description: "Not ready" },
        },
      },
    },
    "/api/v1/auth/register": {
      post: {
        tags: ["Auth"],
        security: [],
        summary: "Register a new facilities organization and admin user",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["organizationName", "name", "email", "password"],
                properties: {
                  organizationName: { type: "string", example: "Haldora Suites Pvt Ltd" },
                  name: { type: "string", example: "Org Admin" },
                  email: { type: "string", format: "email" },
                  password: { type: "string", minLength: 8 },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Organization and admin created" },
          "400": { description: "Validation failed" },
        },
      },
    },
    "/api/v1/auth/login": {
      post: {
        tags: ["Auth"],
        security: [],
        summary: "Authenticate user and issue JWT + HttpOnly refresh cookie",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["organizationId", "email", "password"],
                properties: {
                  organizationId: { type: "string", format: "uuid" },
                  email: { type: "string", format: "email" },
                  password: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Access token and user profile" },
          "401": { description: "Invalid credentials" },
        },
      },
    },
    "/api/v1/auth/refresh": {
      post: {
        tags: ["Auth"],
        security: [],
        summary: "Rotate refresh token cookie and issue new access token",
        responses: {
          "200": { description: "New access token issued" },
          "401": { description: "Missing or expired refresh token" },
        },
      },
    },
    "/api/v1/auth/logout": {
      post: {
        tags: ["Auth"],
        security: [],
        summary: "Revoke active refresh token and clear cookie",
        responses: { "200": { description: "Logged out" } },
      },
    },
    "/api/v1/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Get current authenticated user profile",
        responses: {
          "200": { description: "Authenticated user" },
          "401": { description: "Unauthenticated" },
        },
      },
    },
    "/api/v1/properties": {
      get: {
        tags: ["Organisation"],
        summary: "List properties in the authenticated organization",
        responses: { "200": { description: "List of properties" } },
      },
      post: {
        tags: ["Organisation"],
        summary: "Create a property (ORGANIZATION_ADMIN only)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "address"],
                properties: {
                  name: { type: "string" },
                  address: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Property created" }, "403": { description: "Forbidden" } },
      },
    },
    "/api/v1/properties/{propertyId}": {
      get: {
        tags: ["Organisation"],
        summary: "View property details and units",
        parameters: [{ name: "propertyId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Property detail" }, "404": { description: "Not found" } },
      },
      patch: {
        tags: ["Organisation"],
        summary: "Update a property (ORGANIZATION_ADMIN only)",
        parameters: [{ name: "propertyId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Property updated" }, "404": { description: "Not found" } },
      },
    },
    "/api/v1/units": {
      get: {
        tags: ["Organisation"],
        summary: "List units in the organization (optional ?propertyId filter)",
        parameters: [{ name: "propertyId", in: "query", schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "List of units" } },
      },
      post: {
        tags: ["Organisation"],
        summary: "Create a unit under a same-tenant property (ORGANIZATION_ADMIN only)",
        responses: { "201": { description: "Unit created" } },
      },
    },
    "/api/v1/residents": {
      get: {
        tags: ["Organisation"],
        summary: "List residents (scoped by role and organization)",
        responses: { "200": { description: "List of residents" } },
      },
      post: {
        tags: ["Organisation"],
        summary: "Associate a resident with a unit (Admin / Service Desk)",
        responses: { "201": { description: "Resident created" } },
      },
    },
    "/api/v1/skills": {
      get: {
        tags: ["Organisation"],
        summary: "List organization technician skills",
        responses: { "200": { description: "List of skills" } },
      },
      post: {
        tags: ["Organisation"],
        summary: "Create a technician skill (ORGANIZATION_ADMIN only)",
        responses: { "201": { description: "Skill created" } },
      },
    },
    "/api/v1/technicians": {
      get: {
        tags: ["Organisation"],
        summary: "List technicians with skills and property coverage",
        parameters: [
          { name: "propertyId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "skillId", in: "query", schema: { type: "string", format: "uuid" } },
        ],
        responses: { "200": { description: "List of technicians" } },
      },
      post: {
        tags: ["Organisation"],
        summary: "Create technician profile with optional skills and property coverage",
        responses: { "201": { description: "Technician created" } },
      },
    },
    "/api/v1/technicians/{technicianId}/skills": {
      put: {
        tags: ["Organisation"],
        summary: "Replace technician skills (ORGANIZATION_ADMIN only)",
        parameters: [{ name: "technicianId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Skills updated" } },
      },
    },
    "/api/v1/technicians/{technicianId}/properties": {
      put: {
        tags: ["Organisation"],
        summary: "Replace technician property coverage (ORGANIZATION_ADMIN only)",
        parameters: [{ name: "technicianId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Property coverage updated" } },
      },
    },
    "/api/v1/users": {
      get: {
        tags: ["Organisation"],
        summary: "List organization users (Admin / Service Desk)",
        responses: { "200": { description: "List of users" } },
      },
      post: {
        tags: ["Organisation"],
        summary: "Create an organization user (ORGANIZATION_ADMIN only)",
        responses: { "201": { description: "User created" } },
      },
    },
    "/api/v1/tickets": {
      get: {
        tags: ["Tickets"],
        summary: "List tickets with role scoping, filtering and cursor pagination",
        parameters: [
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100 } },
          { name: "cursor", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "status", in: "query", schema: { type: "string" } },
          { name: "priority", in: "query", schema: { type: "string" } },
          { name: "propertyId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "search", in: "query", schema: { type: "string" } },
        ],
        responses: { "200": { description: "Paginated ticket list" } },
      },
      post: {
        tags: ["Tickets"],
        summary: "Create a maintenance ticket (supports Idempotency-Key header)",
        parameters: [
          {
            name: "Idempotency-Key",
            in: "header",
            required: false,
            schema: { type: "string", maxLength: 128 },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["title", "description"],
                properties: {
                  title: { type: "string", minLength: 3, maxLength: 150 },
                  description: { type: "string", minLength: 1, maxLength: 5000 },
                  priority: { type: "string", enum: ["LOW", "MEDIUM", "HIGH", "URGENT"] },
                  propertyId: { type: "string", format: "uuid" },
                  unitId: { type: "string", format: "uuid" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Ticket created" }, "403": { description: "Technicians cannot create tickets" } },
      },
    },
    "/api/v1/tickets/{ticketId}": {
      get: {
        tags: ["Tickets"],
        summary: "Get ticket detail with chronological event timeline (404 across tenants)",
        parameters: [{ name: "ticketId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Ticket detail" }, "404": { description: "Not found" } },
      },
    },
    "/api/v1/tickets/{ticketId}/status": {
      patch: {
        tags: ["Tickets"],
        summary: "Transition ticket status (enforces state machine & Haldora Suites 7-day reopen rule)",
        parameters: [{ name: "ticketId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["status"],
                properties: {
                  status: { type: "string", enum: ["NEW", "TRIAGED", "ASSIGNED", "IN_PROGRESS", "ON_HOLD", "RESOLVED", "CLOSED"] },
                  reasonCode: {
                    type: "string",
                    enum: ["ISSUE_NOT_FIXED", "ISSUE_RECURRED", "INCORRECT_RESOLUTION", "OTHER"],
                  },
                },
              },
            },
          },
        },
        responses: { "200": { description: "Status updated" }, "400": { description: "Illegal transition or reopen rule violation" } },
      },
    },
    "/api/v1/tickets/{ticketId}/assign": {
      patch: {
        tags: ["Tickets"],
        summary: "Assign a technician safely under concurrency with property coverage validation",
        parameters: [{ name: "ticketId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["technicianId"],
                properties: { technicianId: { type: "string", format: "uuid" } },
              },
            },
          },
        },
        responses: {
          "200": { description: "Assigned" },
          "400": { description: "Technician does not cover property" },
          "409": { description: "Already assigned or not eligible" },
        },
      },
    },
    "/api/v1/tickets/{ticketId}/merge": {
      patch: {
        tags: ["Tickets"],
        summary: "CR-1: Merge duplicate ticket into original ticket transactionally",
        parameters: [{ name: "ticketId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["originalTicketId"],
                properties: { originalTicketId: { type: "string", format: "uuid" } },
              },
            },
          },
        },
        responses: { "200": { description: "Duplicate merged and closed" } },
      },
    },
    "/api/v1/comments/{ticketId}": {
      get: {
        tags: ["Comments"],
        summary: "List comments on a ticket (residents receive public comments only)",
        parameters: [{ name: "ticketId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Comments list" } },
      },
      post: {
        tags: ["Comments"],
        summary: "Add a public or internal comment (supports Idempotency-Key header)",
        parameters: [
          { name: "ticketId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "Idempotency-Key", in: "header", required: false, schema: { type: "string" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["content"],
                properties: {
                  content: { type: "string", minLength: 1 },
                  isInternal: { type: "boolean", default: false },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Comment added" }, "403": { description: "Residents cannot add internal comments" } },
      },
    },
    "/api/v1/tickets/{ticketId}/attachments/presign": {
      post: {
        tags: ["Attachments"],
        summary: "Initiate an attachment upload and receive a presigned PUT URL",
        parameters: [{ name: "ticketId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "201": { description: "Presigned upload URL and pending attachment metadata" } },
      },
    },
    "/api/v1/tickets/{ticketId}/attachments/{attachmentId}/complete": {
      post: {
        tags: ["Attachments"],
        summary: "Verify uploaded file magic bytes & size server-side and trigger thumbnail generation",
        parameters: [
          { name: "ticketId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "attachmentId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { "200": { description: "Verified attachment metadata with signed download/thumbnail URLs" } },
      },
    },
    "/api/v1/tickets/{ticketId}/attachments": {
      get: {
        tags: ["Attachments"],
        summary: "List attachments for a ticket with short-lived download and thumbnail URLs",
        parameters: [{ name: "ticketId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Attachments list" } },
      },
    },
    "/api/v1/webhooks/email/inbound": {
      post: {
        tags: ["Webhooks"],
        security: [],
        summary: "FR-1.05 Inbound email webhook (creates new ticket or threads reply via [TKT-...] token)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["messageId", "to", "from", "subject", "textBody"],
                properties: {
                  messageId: { type: "string", example: "<msg-001@mail.haldora.test>" },
                  organizationId: { type: "string", format: "uuid" },
                  to: { type: "string", format: "email" },
                  from: { type: "string", format: "email" },
                  fromName: { type: "string" },
                  subject: { type: "string", example: "Re: Leaking tap [TKT-A1B2C3D4E5F6]" },
                  textBody: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "New ticket created" },
          "200": { description: "Reply appended or duplicate delivery deduplicated" },
        },
      },
    },
    "/api/v1/audit": {
      get: {
        tags: ["Admin"],
        summary: "NFR-09 List organization audit logs (ORGANIZATION_ADMIN only)",
        parameters: [
          { name: "entity", in: "query", schema: { type: "string" } },
          { name: "action", in: "query", schema: { type: "string" } },
          { name: "limit", in: "query", schema: { type: "integer" } },
          { name: "cursor", in: "query", schema: { type: "string" } },
        ],
        responses: { "200": { description: "Paginated audit log entries" }, "403": { description: "Admin only" } },
      },
    },
    "/api/v1/admin/dead-letter": {
      get: {
        tags: ["Admin"],
        summary: "NFR-06 List failed dead-letter background jobs (ORGANIZATION_ADMIN only)",
        responses: { "200": { description: "List of dead-letter jobs" } },
      },
    },
    "/api/v1/admin/dead-letter/{jobId}/replay": {
      post: {
        tags: ["Admin"],
        summary: "NFR-06 Replay a dead-letter job back into its queue (ORGANIZATION_ADMIN only)",
        parameters: [{ name: "jobId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Job replayed" } },
      },
    },
  },
};
