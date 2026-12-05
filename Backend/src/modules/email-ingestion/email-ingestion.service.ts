import crypto from "node:crypto";
import { EmailIngestionAction, Prisma, TicketPriority, UserRole } from "@prisma/client";
import prisma from "../../config/database";
import { AppError } from "../../utils/app-error";
import { emitTicketEvent } from "../../sockets/ticket.socket";
import type { InboundEmailInput } from "./email-ingestion.validation";

const VALID_REPLY_TOKEN_REGEX = /\[?(TKT-[A-F0-9]{12})\]?/i;
const ANY_TOKEN_LIKE_REGEX = /\[TKT-[^\]]*\]/gi;
const UUID_REGEX =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export function generateReplyToken(): string {
  return `TKT-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
}

export function extractReplyToken(subject: string): string | null {
  const match = subject.match(VALID_REPLY_TOKEN_REGEX);
  return match ? match[1].toUpperCase() : null;
}

export function resolveOrganizationId(input: InboundEmailInput): string {
  if (input.organizationId) {
    return input.organizationId;
  }

  // Extract from plus-addressed inbound email: support+<orgUuid>@inbound.deskops.local
  const localPart = input.to.split("@")[0] ?? "";
  const plusIndex = localPart.indexOf("+");
  if (plusIndex !== -1) {
    const candidate = localPart.slice(plusIndex + 1);
    const uuidMatch = candidate.match(UUID_REGEX);
    if (uuidMatch) {
      return uuidMatch[0];
    }
  }

  throw new AppError(
    "Unable to identify organization from inbound email recipient or payload.",
    400,
  );
}

export async function processInboundEmail(input: InboundEmailInput) {
  const organizationId = resolveOrganizationId(input);
  const senderEmail = input.from.toLowerCase();

  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { id: true },
  });
  if (!organization) {
    throw new AppError("Organization not found.", 404);
  }

  // Fast-path idempotency check
  const existingLog = await prisma.emailIngestionLog.findUnique({
    where: {
      organizationId_messageId: {
        organizationId,
        messageId: input.messageId,
      },
    },
  });

  if (existingLog) {
    return {
      deduplicated: true,
      action: existingLog.action,
      ticketId: existingLog.ticketId,
      commentId: existingLog.commentId,
      replyToken: existingLog.ticketId
        ? (
            await prisma.ticket.findFirst({
              where: { id: existingLog.ticketId, organizationId },
              select: { replyToken: true },
            })
          )?.replyToken ?? null
        : null,
    };
  }

  // Resolve sender within the tenant (matching User or Resident, fallback to org admin for system actor)
  const [matchingUser, matchingResident, fallbackAdmin] = await Promise.all([
    prisma.user.findFirst({
      where: { organizationId, email: senderEmail, isActive: true },
      select: { id: true, name: true },
    }),
    prisma.resident.findFirst({
      where: { organizationId, email: senderEmail, isActive: true },
      include: { unit: { select: { id: true, propertyId: true } } },
    }),
    prisma.user.findFirst({
      where: {
        organizationId,
        role: UserRole.ORGANIZATION_ADMIN,
        isActive: true,
      },
      select: { id: true },
    }),
  ]);

  const actorUserId =
    matchingUser?.id ?? matchingResident?.userId ?? fallbackAdmin?.id ?? null;

  const senderHeader = input.fromName
    ? `${input.fromName} <${senderEmail}>`
    : senderEmail;

  const extractedToken = extractReplyToken(input.subject);

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Double check inside transaction for race safety
      const racedLog = await tx.emailIngestionLog.findUnique({
        where: {
          organizationId_messageId: {
            organizationId,
            messageId: input.messageId,
          },
        },
      });
      if (racedLog) {
        return {
          deduplicated: true,
          action: racedLog.action,
          ticketId: racedLog.ticketId,
          commentId: racedLog.commentId,
          replyToken: null as string | null,
          warning: undefined as string | undefined,
        };
      }

      if (extractedToken) {
        // Strictly scoped to this organizationId (cross-tenant token cannot match)
        const existingTicket = await tx.ticket.findFirst({
          where: {
            organizationId,
            replyToken: extractedToken,
          },
          select: {
            id: true,
            replyToken: true,
            mergedIntoId: true,
          },
        });

        if (existingTicket) {
          // If duplicate was merged, route reply to the original ticket in the same org
          const targetTicketId = existingTicket.mergedIntoId ?? existingTicket.id;

          const comment = await tx.comment.create({
            data: {
              organizationId,
              ticketId: targetTicketId,
              authorId: actorUserId ?? `email:${senderEmail}`,
              content: `[Email reply from ${senderHeader}]\n\n${input.textBody}`,
              isInternal: false,
            },
          });

          await tx.emailIngestionLog.create({
            data: {
              organizationId,
              messageId: input.messageId,
              senderEmail,
              subject: input.subject,
              ticketId: targetTicketId,
              commentId: comment.id,
              action: EmailIngestionAction.REPLY_APPENDED,
            },
          });

          return {
            deduplicated: false,
            action: EmailIngestionAction.REPLY_APPENDED,
            ticketId: targetTicketId,
            commentId: comment.id,
            replyToken: existingTicket.replyToken,
            warning: undefined as string | undefined,
          };
        }
      }

      // No valid matching reply token in this organization -> create a new ticket safely
      const cleanedTitle = input.subject
        .replace(ANY_TOKEN_LIKE_REGEX, "")
        .replace(/^(re|fwd?):\s*/i, "")
        .trim()
        .slice(0, 150);

      const finalTitle =
        cleanedTitle.length >= 3 ? cleanedTitle : "Inbound Email Maintenance Request";

      const newReplyToken = generateReplyToken();
      const ticket = await tx.ticket.create({
        data: {
          organizationId,
          createdById: actorUserId,
          propertyId: matchingResident?.unit?.propertyId,
          unitId: matchingResident?.unit?.id,
          replyToken: newReplyToken,
          title: finalTitle,
          description: `[Reported via email by ${senderHeader}]\n\n${input.textBody}`,
          priority: TicketPriority.MEDIUM,
        },
      });

      await tx.emailIngestionLog.create({
        data: {
          organizationId,
          messageId: input.messageId,
          senderEmail,
          subject: input.subject,
          ticketId: ticket.id,
          action: EmailIngestionAction.TICKET_CREATED,
        },
      });

      const hadUnknownOrInvalidToken =
        Boolean(extractedToken) || ANY_TOKEN_LIKE_REGEX.test(input.subject);

      return {
        deduplicated: false,
        action: EmailIngestionAction.TICKET_CREATED,
        ticketId: ticket.id,
        commentId: null as string | null,
        replyToken: newReplyToken,
        warning: hadUnknownOrInvalidToken
          ? "No matching ticket found for reply token in this organization; created a new ticket."
          : undefined,
      };
    });

    if (!result.deduplicated && result.ticketId) {
      if (result.action === EmailIngestionAction.TICKET_CREATED) {
        emitTicketEvent({
          organizationId,
          ticketId: result.ticketId,
          event: "ticket:created",
          payload: {
            ticketId: result.ticketId,
            source: "EMAIL",
            replyToken: result.replyToken,
          },
        });
      } else if (result.action === EmailIngestionAction.REPLY_APPENDED) {
        emitTicketEvent({
          organizationId,
          ticketId: result.ticketId,
          event: "ticket:comment_added",
          payload: {
            ticketId: result.ticketId,
            commentId: result.commentId,
            isInternal: false,
            source: "EMAIL",
          },
        });
      }
    }

    return result;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existing = await prisma.emailIngestionLog.findUnique({
        where: {
          organizationId_messageId: {
            organizationId,
            messageId: input.messageId,
          },
        },
      });
      if (existing) {
        return {
          deduplicated: true,
          action: existing.action,
          ticketId: existing.ticketId,
          commentId: existing.commentId,
          replyToken: null,
        };
      }
    }
    throw error;
  }
}
