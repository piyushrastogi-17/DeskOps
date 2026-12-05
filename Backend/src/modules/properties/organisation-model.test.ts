import request from "supertest";
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import app from "../../app";
import prisma from "../../config/database";

describe("FR-1.01 Organisation model, tenancy & technician coverage", () => {
  const organizationIds: string[] = [];
  const password = "TestPassword123";

  let orgAId: string;
  let orgAToken: string;
  let orgAResidentToken: string;
  let orgAResidentUserId: string;
  let orgATechUserId: string;
  let orgATechProfileId: string;
  let orgAProperty1Id: string;
  let orgAProperty2Id: string;
  let orgAUnit1Id: string;
  let orgAUnit2Id: string;
  let orgASkillPlumbingId: string;

  let orgBId: string;
  let orgBToken: string;
  let orgBPropertyId: string;
  let orgBUnitId: string;
  let orgBSkillId: string;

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
    const orgA = await registerOrg("HaldoraA");
    orgAId = orgA.organizationId;
    orgAToken = orgA.token;

    const orgB = await registerOrg("OtherOrgB");
    orgBId = orgB.organizationId;
    orgBToken = orgB.token;

    const passwordHash = await bcrypt.hash(password, 10);

    const residentUser = await prisma.user.create({
      data: {
        organizationId: orgAId,
        name: "Org A Resident",
        email: `resident-${crypto.randomUUID()}@test.com`,
        passwordHash,
        role: UserRole.RESIDENT,
      },
    });
    orgAResidentUserId = residentUser.id;

    const residentLogin = await request(app).post("/api/v1/auth/login").send({
      organizationId: orgAId,
      email: residentUser.email,
      password,
    });
    expect(residentLogin.status).toBe(200);
    orgAResidentToken = residentLogin.body.data.accessToken;

    const techUser = await prisma.user.create({
      data: {
        organizationId: orgAId,
        name: "Org A Technician",
        email: `tech-${crypto.randomUUID()}@test.com`,
        passwordHash,
        role: UserRole.TECHNICIAN,
      },
    });
    orgATechUserId = techUser.id;
  });

  afterAll(async () => {
    for (const organizationId of organizationIds) {
      await prisma.auditLog.deleteMany({ where: { organizationId } });
      await prisma.comment.deleteMany({ where: { organizationId } });
      await prisma.watcher.deleteMany({ where: { organizationId } });
      await prisma.ticketEvent.deleteMany({ where: { organizationId } });
      await prisma.ticket.deleteMany({ where: { organizationId } });
      await prisma.technicianSkill.deleteMany({ where: { organizationId } });
      await prisma.technicianProperty.deleteMany({ where: { organizationId } });
      await prisma.technician.deleteMany({ where: { organizationId } });
      await prisma.skill.deleteMany({ where: { organizationId } });
      await prisma.resident.deleteMany({ where: { organizationId } });
      await prisma.unit.deleteMany({ where: { organizationId } });
      await prisma.property.deleteMany({ where: { organizationId } });
      await prisma.refreshToken.deleteMany({ where: { organizationId } });
      await prisma.user.deleteMany({ where: { organizationId } });
      await prisma.organization.deleteMany({ where: { id: organizationId } });
    }
  });

  it("creates, lists, views, and updates properties with tenant isolation", async () => {
    const p1 = await request(app)
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ name: "Tower A", address: "101 Koregaon Park, Pune" });
    expect(p1.status).toBe(201);
    orgAProperty1Id = p1.body.data.id;

    const p2 = await request(app)
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ name: "Tower B", address: "102 Koregaon Park, Pune" });
    expect(p2.status).toBe(201);
    orgAProperty2Id = p2.body.data.id;

    const pB = await request(app)
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${orgBToken}`)
      .send({ name: "Org B Building", address: "500 Baner Road, Pune" });
    expect(pB.status).toBe(201);
    orgBPropertyId = pB.body.data.id;

    // Resident denied creating property
    const denied = await request(app)
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${orgAResidentToken}`)
      .send({ name: "Unauthorized Tower", address: "Nowhere" });
    expect(denied.status).toBe(403);

    // Org A list contains only Org A properties
    const listA = await request(app)
      .get("/api/v1/properties")
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(listA.status).toBe(200);
    expect(listA.body.data.map((p: { id: string }) => p.id)).toContain(orgAProperty1Id);
    expect(listA.body.data.map((p: { id: string }) => p.id)).not.toContain(orgBPropertyId);

    // Cross-tenant property access returns 404
    const crossGet = await request(app)
      .get(`/api/v1/properties/${orgBPropertyId}`)
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(crossGet.status).toBe(404);

    // Update property
    const updated = await request(app)
      .patch(`/api/v1/properties/${orgAProperty1Id}`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ address: "101 Koregaon Park Annex, Pune" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.address).toBe("101 Koregaon Park Annex, Pune");

    // Cross-tenant update returns 404
    const crossUpdate = await request(app)
      .patch(`/api/v1/properties/${orgBPropertyId}`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ name: "Hijacked" });
    expect(crossUpdate.status).toBe(404);
  });

  it("creates and lists units and prevents cross-tenant property-unit links", async () => {
    const u1 = await request(app)
      .post(`/api/v1/properties/${orgAProperty1Id}/units`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ label: "A-101", floor: 1 });
    expect(u1.status).toBe(201);
    orgAUnit1Id = u1.body.data.id;

    const u2 = await request(app)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ propertyId: orgAProperty2Id, label: "B-204", floor: 2 });
    expect(u2.status).toBe(201);
    orgAUnit2Id = u2.body.data.id;

    const uB = await request(app)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${orgBToken}`)
      .send({ propertyId: orgBPropertyId, label: "X-999", floor: 9 });
    expect(uB.status).toBe(201);
    orgBUnitId = uB.body.data.id;

    // Org A cannot create unit under Org B's property
    const crossCreate = await request(app)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ propertyId: orgBPropertyId, label: "Illegal-1" });
    expect(crossCreate.status).toBe(404);

    // Org A cannot read Org B's unit
    const crossGet = await request(app)
      .get(`/api/v1/units/${orgBUnitId}`)
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(crossGet.status).toBe(404);

    // List property units
    const listP1 = await request(app)
      .get(`/api/v1/properties/${orgAProperty1Id}/units`)
      .set("Authorization", `Bearer ${orgAToken}`);
    expect(listP1.status).toBe(200);
    expect(listP1.body.data).toHaveLength(1);
    expect(listP1.body.data[0].label).toBe("A-101");
  });

  it("associates residents with units and blocks cross-tenant associations", async () => {
    const resCreate = await request(app)
      .post("/api/v1/residents")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({
        unitId: orgAUnit1Id,
        userId: orgAResidentUserId,
        name: "Aarav Sharma",
        email: "aarav.sharma@haldora.test",
        phone: "+91-9800000001",
      });
    expect(resCreate.status).toBe(201);
    expect(resCreate.body.data.unit.label).toBe("A-101");

    // Cross-tenant unit association rejected
    const crossRes = await request(app)
      .post("/api/v1/residents")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({
        unitId: orgBUnitId,
        name: "Cross Tenant Resident",
        email: "cross@haldora.test",
      });
    expect(crossRes.status).toBe(404);

    // Org B cannot see Org A's resident
    const crossRead = await request(app)
      .get(`/api/v1/residents/${resCreate.body.data.id}`)
      .set("Authorization", `Bearer ${orgBToken}`);
    expect(crossRead.status).toBe(404);

    // Resident can see own resident record
    const ownList = await request(app)
      .get("/api/v1/residents")
      .set("Authorization", `Bearer ${orgAResidentToken}`);
    expect(ownList.status).toBe(200);
    expect(ownList.body.data).toHaveLength(1);
  });

  it("manages technician skills and property coverage with strict tenant isolation", async () => {
    const skillA = await request(app)
      .post("/api/v1/skills")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ name: "Plumbing" });
    expect(skillA.status).toBe(201);
    orgASkillPlumbingId = skillA.body.data.id;

    const skillB = await request(app)
      .post("/api/v1/skills")
      .set("Authorization", `Bearer ${orgBToken}`)
      .send({ name: "HVAC" });
    expect(skillB.status).toBe(201);
    orgBSkillId = skillB.body.data.id;

    // Create technician profile for Org A technician user covering Tower A only
    const techRes = await request(app)
      .post("/api/v1/technicians")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({
        userId: orgATechUserId,
        skillIds: [orgASkillPlumbingId],
        propertyIds: [orgAProperty1Id],
      });
    expect(techRes.status).toBe(201);
    orgATechProfileId = techRes.body.data.id;
    expect(techRes.body.data.skills).toHaveLength(1);
    expect(techRes.body.data.properties).toHaveLength(1);

    // Reject cross-tenant skill assignment
    const crossSkill = await request(app)
      .post(`/api/v1/technicians/${orgATechProfileId}/skills`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ skillId: orgBSkillId });
    expect(crossSkill.status).toBe(404);

    // Reject cross-tenant property coverage assignment
    const crossProp = await request(app)
      .post(`/api/v1/technicians/${orgATechProfileId}/properties`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ propertyId: orgBPropertyId });
    expect(crossProp.status).toBe(404);
  });

  it("enforces technician property coverage during ticket assignment", async () => {
    // Ticket in Tower A (covered by technician)
    const coveredTicketRes = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({
        title: "Sink leak in A-101",
        description: "Leaking tap under kitchen sink",
        propertyId: orgAProperty1Id,
        unitId: orgAUnit1Id,
      });
    expect(coveredTicketRes.status).toBe(201);
    expect(coveredTicketRes.body.data.propertyId).toBe(orgAProperty1Id);
    const coveredTicketId = coveredTicketRes.body.data.id;

    // Move to TRIAGED
    await request(app)
      .patch(`/api/v1/tickets/${coveredTicketId}/status`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ status: "TRIAGED" });

    // Assigning technician who covers Tower A succeeds
    const validAssign = await request(app)
      .patch(`/api/v1/tickets/${coveredTicketId}/assign`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ technicianId: orgATechUserId });
    expect(validAssign.status).toBe(200);
    expect(validAssign.body.data.assignedToId).toBe(orgATechUserId);

    // Ticket in Tower B (NOT covered by technician)
    const uncoveredTicketRes = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({
        title: "AC issue in B-204",
        description: "AC not cooling",
        propertyId: orgAProperty2Id,
        unitId: orgAUnit2Id,
      });
    expect(uncoveredTicketRes.status).toBe(201);
    const uncoveredTicketId = uncoveredTicketRes.body.data.id;

    await request(app)
      .patch(`/api/v1/tickets/${uncoveredTicketId}/status`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ status: "TRIAGED" });

    // Assigning technician who does NOT cover Tower B is rejected
    const invalidAssign = await request(app)
      .patch(`/api/v1/tickets/${uncoveredTicketId}/assign`)
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({ technicianId: orgATechUserId });
    expect(invalidAssign.status).toBe(400);
    expect(invalidAssign.body.error.message).toContain("does not cover");

    // Cross-tenant property on ticket creation is rejected with 404
    const crossTicket = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({
        title: "Cross tenant ticket",
        description: "Should fail",
        propertyId: orgBPropertyId,
      });
    expect(crossTicket.status).toBe(404);

    // Mismatched unit and property is rejected with 400
    const mismatchTicket = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${orgAToken}`)
      .send({
        title: "Mismatch ticket",
        description: "Unit B-204 is not in Tower A",
        propertyId: orgAProperty1Id,
        unitId: orgAUnit2Id,
      });
    expect(mismatchTicket.status).toBe(400);
  });
});
