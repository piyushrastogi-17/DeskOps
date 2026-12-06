import http from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import bcrypt from "bcryptjs";
import { io as ioc, type Socket as ClientSocket } from "socket.io-client";
import type { Server as SocketIOServer } from "socket.io";
import { UserRole } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import app from "../app";
import prisma from "../config/database";
import { initSocketServer } from "./socket";
import { setSocketServer } from "./ticket.socket";

describe("FR-1.06 Real-time updates via Socket.io (auth, RBAC & tenant isolation)", () => {
  const organizationIds: string[] = [];
  const password = "TestPassword123";

  let httpServer: http.Server;
  let ioServer: SocketIOServer;
  let serverUrl: string;

  let orgAId: string;
  let orgAAdminToken: string;
  let orgAResidentToken: string;
  let orgATicketId: string;
  let orgBAdminToken: string;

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

  function connectClient(token?: string): Promise<ClientSocket> {
    return new Promise((resolve, reject) => {
      const socket = ioc(serverUrl, {
        transports: ["websocket"],
        auth: token ? { token } : {},
        reconnection: false,
      });
      socket.once("connect", () => resolve(socket));
      socket.once("connect_error", (err) => {
        socket.close();
        reject(err);
      });
    });
  }

  beforeAll(async () => {
    httpServer = http.createServer(app);
    ioServer = initSocketServer(httpServer);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    serverUrl = `http://127.0.0.1:${addr.port}`;

    const orgA = await registerOrg("SocketOrgA");
    orgAId = orgA.organizationId;
    orgAAdminToken = orgA.token;

    const orgB = await registerOrg("SocketOrgB");
    orgBAdminToken = orgB.token;

    const passwordHash = await bcrypt.hash(password, 10);
    const resident = await prisma.user.create({
      data: {
        organizationId: orgAId,
        name: "Socket Resident",
        email: `sock-res-${crypto.randomUUID()}@test.com`,
        passwordHash,
        role: UserRole.RESIDENT,
      },
    });
    const resLogin = await request(app).post("/api/v1/auth/login").send({
      organizationId: orgAId,
      email: resident.email,
      password,
    });
    orgAResidentToken = resLogin.body.data.accessToken;

    const ticket = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${orgAResidentToken}`)
      .send({
        title: "Real-time AC check",
        description: "Testing live socket updates.",
      });
    expect(ticket.status).toBe(201);
    orgATicketId = ticket.body.data.id;
  });

  afterAll(async () => {
    setSocketServer(null);
    await new Promise<void>((resolve) => ioServer.close(() => resolve()));
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));

    for (const organizationId of organizationIds) {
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

  it("rejects unauthenticated socket connections", async () => {
    await expect(connectClient()).rejects.toThrow(/Authentication token required/i);
    await expect(connectClient("invalid.jwt.token")).rejects.toThrow(
      /Invalid or expired authentication token/i,
    );
  });

  it("blocks Organization B from subscribing to or receiving Organization A's ticket events", async () => {
    const orgASocket = await connectClient(orgAAdminToken);
    const orgBSocket = await connectClient(orgBAdminToken);

    try {
      const subA = await new Promise<{ ok: boolean }>((resolve) => {
        orgASocket.emit("ticket:subscribe", { ticketId: orgATicketId }, resolve);
      });
      expect(subA.ok).toBe(true);

      const subB = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        orgBSocket.emit("ticket:subscribe", { ticketId: orgATicketId }, resolve);
      });
      expect(subB.ok).toBe(false);

      let orgBReceivedEvent = false;
      orgBSocket.on("ticket:status_changed", () => {
        orgBReceivedEvent = true;
      });
      orgBSocket.on("ticket:updated", () => {
        orgBReceivedEvent = true;
      });

      const orgAEventPromise = new Promise<{ status: string; ticketId: string }>(
        (resolve) => {
          orgASocket.once("ticket:status_changed", resolve);
        },
      );

      const transition = await request(app)
        .patch(`/api/v1/tickets/${orgATicketId}/status`)
        .set("Authorization", `Bearer ${orgAAdminToken}`)
        .send({ status: "TRIAGED" });
      expect(transition.status).toBe(200);

      const received = await orgAEventPromise;
      expect(received.ticketId).toBe(orgATicketId);
      expect(received.status).toBe("TRIAGED");

      await new Promise((r) => setTimeout(r, 150));
      expect(orgBReceivedEvent).toBe(false);
    } finally {
      orgASocket.close();
      orgBSocket.close();
    }
  });

  it("delivers public comments to residents but NEVER delivers internal comments to residents", async () => {
    const residentSocket = await connectClient(orgAResidentToken);
    const adminSocket = await connectClient(orgAAdminToken);

    try {
      const subRes = await new Promise<{ ok: boolean }>((resolve) => {
        residentSocket.emit("ticket:subscribe", { ticketId: orgATicketId }, resolve);
      });
      expect(subRes.ok).toBe(true);

      const subAdmin = await new Promise<{ ok: boolean }>((resolve) => {
        adminSocket.emit("ticket:subscribe", { ticketId: orgATicketId }, resolve);
      });
      expect(subAdmin.ok).toBe(true);

      const residentComments: Array<{ isInternal: boolean; content: string }> = [];
      residentSocket.on("ticket:comment_added", (payload) => {
        residentComments.push(payload);
      });

      const adminInternalPromise = new Promise<{ isInternal: boolean }>((resolve) => {
        adminSocket.once("ticket:comment_added", resolve);
      });

      // Staff posts an internal note
      const internalPost = await request(app)
        .post(`/api/v1/comments/${orgATicketId}`)
        .set("Authorization", `Bearer ${orgAAdminToken}`)
        .send({ content: "Secret internal staff note", isInternal: true });
      expect(internalPost.status).toBe(201);

      const adminSawInternal = await adminInternalPromise;
      expect(adminSawInternal.isInternal).toBe(true);

      await new Promise((r) => setTimeout(r, 150));
      expect(residentComments).toHaveLength(0);

      // Staff posts a public comment -> resident MUST receive it
      const residentPublicPromise = new Promise<{ isInternal: boolean; content: string }>(
        (resolve) => {
          residentSocket.once("ticket:comment_added", resolve);
        },
      );

      const publicPost = await request(app)
        .post(`/api/v1/comments/${orgATicketId}`)
        .set("Authorization", `Bearer ${orgAAdminToken}`)
        .send({ content: "Technician will visit at 3 PM", isInternal: false });
      expect(publicPost.status).toBe(201);

      const residentSawPublic = await residentPublicPromise;
      expect(residentSawPublic.isInternal).toBe(false);
      expect(residentSawPublic.content).toBe("Technician will visit at 3 PM");
    } finally {
      residentSocket.close();
      adminSocket.close();
    }
  });

  it("delivers real-time ticket:assigned notification directly to the assigned technician without joining the ticket room", async () => {
    const passwordHash = await bcrypt.hash(password, 10);
    const tech = await prisma.user.create({
      data: {
        organizationId: orgAId,
        name: "Socket Technician",
        email: `sock-tech-${crypto.randomUUID()}@test.com`,
        passwordHash,
        role: UserRole.TECHNICIAN,
      },
    });
    const techLogin = await request(app).post("/api/v1/auth/login").send({
      organizationId: orgAId,
      email: tech.email,
      password,
    });
    const techSocket = await connectClient(techLogin.body.data.accessToken);
    const orgBSocket = await connectClient(orgBAdminToken);

    try {
      let orgBReceived = false;
      orgBSocket.on("ticket:assigned", () => {
        orgBReceived = true;
      });

      const techAssignedPromise = new Promise<{
        ticketId: string;
        assignedToId: string;
      }>((resolve) => {
        techSocket.once("ticket:assigned", resolve);
      });

      const assignRes = await request(app)
        .patch(`/api/v1/tickets/${orgATicketId}/assign`)
        .set("Authorization", `Bearer ${orgAAdminToken}`)
        .send({ technicianId: tech.id });
      expect(assignRes.status).toBe(200);

      const received = await techAssignedPromise;
      expect(received.ticketId).toBe(orgATicketId);
      expect(received.assignedToId).toBe(tech.id);

      await new Promise((r) => setTimeout(r, 150));
      expect(orgBReceived).toBe(false);
    } finally {
      techSocket.close();
      orgBSocket.close();
    }
  });
});
