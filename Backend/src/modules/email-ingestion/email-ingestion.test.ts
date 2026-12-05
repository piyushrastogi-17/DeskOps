import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../../app";
import prisma from "../../config/database";

describe("FR-1.05 Email-to-ticket inbound webhook", () => {
  const organizationIds: string[] = [];
  const password = "TestPassword123";

  let orgAId: string;
  let orgAToken: string;
  let orgBId: string;
  let orgBToken: string;
  let orgATicketId: string;
  let orgAReplyToken: string;

  async function registerOrg(label: string) {
    const unique = crypto.randomUUID();
    const email = `${label.toLowerCase()}-${unique}@test.com`;
    const reg = await request(app).post("/api/v1/auth/register").send({
      organizationName: `${label} ${unique}`,
      name: `${label} Admin`,
      email,
      password,
    });
    expect(reg.status).toBe(201);
    const organizationId = reg.body.data.user.organizationId as string;
    organizationIds.push(organizationId);

    const login = await request(app).post("/api/v1/auth/login").send({
      organizationId,
      email,
      password,
    });
    expect(login.status).toBe(200);
    return { organizationId, token: login.body.data.accessToken as string };
  }

  beforeAll(async () => {
    const orgA = await registerOrg("EmailOrgA");
    orgAId = orgA.organizationId;
    orgAToken = orgA.token;

    const orgB = await registerOrg("EmailOrgB");
    orgBId = orgB.organizationId;
    orgBToken = orgB.token;
  });

  afterAll(async () => {
    for (const organizationId of organizationIds) {
      await prisma.emailIngestionLog.deleteMany({ where: { organizationId } });
      await prisma.auditLog.deleteMany({ where: { organizationId } });
      await prisma.comment.deleteMany({ where: { organizationId } });
      await prisma.watcher.deleteMany({ where: { organizationId } });
      await prisma.ticketEvent.deleteMany({ where: { organizationId } });
      await prisma.ticket.deleteMany({ where: { organizationId } });
      await prisma.refreshToken.deleteMany({ where: { organizationId } });
      await prisma.user.deleteMany({ where: { organizationId } });
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
  });

  it("creates a new ticket with a unique reply token from an inbound email", async () => {
    const messageId = `<msg-new-${crypto.randomUUID()}@mail.haldora.test>`;
    const res = await request(app)
      .post("/api/v1/webhooks/email/inbound")
      .send({
        messageId,
        to: `support+${orgAId}@inbound.deskops.local`,
        from: "guest101@haldora.test",
        fromName: "Meera Nair",
        subject: "Bathroom geyser not heating",
        textBody: "The hot water geyser in Flat 402 is not turning on.",
      });

    expect(res.status).toBe(201);
    expect(res.body.data.action).toBe("TICKET_CREATED");
    expect(res.body.data.deduplicated).toBe(false);
    expect(res.body.data.replyToken).toMatch(/^TKT-[A-F0-9]{12}$/);

    orgATicketId = res.body.data.ticketId;
    orgAReplyToken = res.body.data.replyToken;

    const ticket = await request(app)
      .get(`/api/v1/tickets/${orgATicketId}`)
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(ticket.status).toBe(200);
    expect(ticket.body.data.title).toBe("Bathroom geyser not heating");
    expect(ticket.body.data.description).toContain("Meera Nair");
  });

  it("threads a reply onto the matching existing ticket when reply token is in the subject", async () => {
    const res = await request(app)
      .post("/api/v1/webhooks/email/inbound")
      .send({
        messageId: `<msg-reply-${crypto.randomUUID()}@mail.haldora.test>`,
        to: `support+${orgAId}@inbound.deskops.local`,
        from: "guest101@haldora.test",
        fromName: "Meera Nair",
        subject: `Re: Bathroom geyser not heating [${orgAReplyToken}]`,
        textBody: "Also noticed the indicator light blinks red.",
      });

    expect(res.status).toBe(200);
    expect(res.body.data.action).toBe("REPLY_APPENDED");
    expect(res.body.data.ticketId).toBe(orgATicketId);
    expect(res.body.data.commentId).toBeTruthy();

    const comments = await request(app)
      .get(`/api/v1/comments/${orgATicketId}`)
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(comments.status).toBe(200);
    expect(comments.body.data).toHaveLength(1);
    expect(comments.body.data[0].isInternal).toBe(false);
    expect(comments.body.data[0].content).toContain("indicator light blinks red");
  });

  it("deduplicates repeated webhook deliveries with the same messageId", async () => {
    const duplicateMessageId = `<msg-dup-${crypto.randomUUID()}@mail.haldora.test>`;
    const payload = {
      messageId: duplicateMessageId,
      to: `support+${orgAId}@inbound.deskops.local`,
      from: "guest101@haldora.test",
      subject: `Re: Follow up [${orgAReplyToken}]`,
      textBody: "Please send technician after 5 PM.",
    };

    const first = await request(app)
      .post("/api/v1/webhooks/email/inbound")
      .send(payload);
    expect(first.status).toBe(200);
    expect(first.body.data.deduplicated).toBe(false);

    const second = await request(app)
      .post("/api/v1/webhooks/email/inbound")
      .send(payload);
    expect(second.status).toBe(200);
    expect(second.body.data.deduplicated).toBe(true);
    expect(second.body.data.commentId).toBe(first.body.data.commentId);

    const comments = await request(app)
      .get(`/api/v1/comments/${orgATicketId}`)
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(comments.body.data).toHaveLength(2);
  });

  it("handles unknown and invalid reply tokens safely without corrupting existing tickets", async () => {
    const unknownRes = await request(app)
      .post("/api/v1/webhooks/email/inbound")
      .send({
        messageId: `<msg-unknown-${crypto.randomUUID()}@mail.haldora.test>`,
        organizationId: orgAId,
        to: "support@inbound.deskops.local",
        from: "guest102@haldora.test",
        subject: "Re: Hallway light [TKT-FFFFFFFFFFFF]",
        textBody: "Hallway bulb fused on floor 3.",
      });
    expect(unknownRes.status).toBe(201);
    expect(unknownRes.body.data.action).toBe("TICKET_CREATED");
    expect(unknownRes.body.data.warning).toBeTruthy();

    const invalidRes = await request(app)
      .post("/api/v1/webhooks/email/inbound")
      .send({
        messageId: `<msg-invalid-${crypto.randomUUID()}@mail.haldora.test>`,
        organizationId: orgAId,
        to: "support@inbound.deskops.local",
        from: "guest103@haldora.test",
        subject: "Broken lock [TKT-INVALID!!]",
        textBody: "Main door lock jams.",
      });
    expect(invalidRes.status).toBe(201);
    expect(invalidRes.body.data.action).toBe("TICKET_CREATED");
  });

  it("enforces tenant isolation when Organization B sends Organization A's reply token", async () => {
    const commentsBefore = await request(app)
      .get(`/api/v1/comments/${orgATicketId}`)
      .set("Authorization", `Bearer ${orgAToken}`);
    const countBefore = commentsBefore.body.data.length;

    const crossAttempt = await request(app)
      .post("/api/v1/webhooks/email/inbound")
      .send({
        messageId: `<msg-cross-${crypto.randomUUID()}@mail.haldora.test>`,
        to: `support+${orgBId}@inbound.deskops.local`,
        from: "attacker@orgb.test",
        subject: `Re: Hijack attempt [${orgAReplyToken}]`,
        textBody: "Trying to inject a comment into Org A's ticket.",
      });

    // Must create an isolated ticket in Org B instead of touching Org A's ticket
    expect(crossAttempt.status).toBe(201);
    expect(crossAttempt.body.data.action).toBe("TICKET_CREATED");
    expect(crossAttempt.body.data.ticketId).not.toBe(orgATicketId);

    // Verify Org A's ticket comments are completely untouched
    const commentsAfter = await request(app)
      .get(`/api/v1/comments/${orgATicketId}`)
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(commentsAfter.body.data).toHaveLength(countBefore);

    // Verify the newly created ticket belongs to Org B
    const orgBTicket = await request(app)
      .get(`/api/v1/tickets/${crossAttempt.body.data.ticketId}`)
      .set("Authorization", `Bearer ${orgBToken}`);
    expect(orgBTicket.status).toBe(200);
  });
});
