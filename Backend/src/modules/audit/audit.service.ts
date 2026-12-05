import { Prisma } from "@prisma/client";
import prisma from "../../config/database";
import { logger } from "../../config/logger";

export interface AuditLogInput {
  organizationId: string;
  actorId?: string | null;
  actorRole?: string | null;
  entity: string;
  entityId: string;
  action: string;
  previousValue?: unknown;
  newValue?: unknown;
  requestId?: string | null;
}

export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        organizationId: input.organizationId,
        actorId: input.actorId ?? null,
        actorRole: input.actorRole ?? null,
        entity: input.entity,
        entityId: input.entityId,
        action: input.action,
        previousValue:
          input.previousValue !== undefined
            ? (input.previousValue as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        newValue:
          input.newValue !== undefined
            ? (input.newValue as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        requestId: input.requestId ?? null,
      },
    });
  } catch (error) {
    logger.warn(
      { err: error, entity: input.entity, action: input.action },
      "Failed to write audit log entry",
    );
  }
}

export async function listAuditLogs(
  organizationId: string,
  options?: {
    entity?: string;
    action?: string;
    limit?: number;
    cursor?: string;
  },
) {
  const limit = Math.min(Math.max(options?.limit ?? 50, 1), 100);

  const items = await prisma.auditLog.findMany({
    where: {
      organizationId,
      ...(options?.entity ? { entity: options.entity } : {}),
      ...(options?.action ? { action: options.action } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(options?.cursor
      ? {
          cursor: { id: options.cursor },
          skip: 1,
        }
      : {}),
  });

  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, limit) : items;
  const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;

  // Enrich actor names in one query (no N+1)
  const actorIds = [
    ...new Set(page.map((item) => item.actorId).filter((id): id is string => Boolean(id))),
  ];
  const actors =
    actorIds.length > 0
      ? await prisma.user.findMany({
          where: { organizationId, id: { in: actorIds } },
          select: { id: true, name: true, email: true, role: true },
        })
      : [];
  const actorMap = new Map(actors.map((a) => [a.id, a]));

  return {
    items: page.map((item) => ({
      ...item,
      actor: item.actorId ? actorMap.get(item.actorId) ?? null : null,
    })),
    pagination: {
      limit,
      hasMore,
      nextCursor,
    },
  };
}
