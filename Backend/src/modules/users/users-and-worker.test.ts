import request from "supertest";
import sharp from "sharp";
import { UserRole } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import app from "../../app";
import prisma from "../../config/database";
import { putObjectBuffer } from "../../services/storage.service";
import { processThumbnailJob } from "../../queues/thumbnail.queue";

describe("Users management, FR-1.01 update flows & idempotent thumbnail worker", () => {
  const organizationIds: string[] = [];
  const password = "TestPassword123";

  let orgId: string;
  let adminToken: string;
  let techUserId: string;
  let techProfileId: string;
  let propertyId: string;
  let unitId: string;
  let skillId: string;

  beforeAll(async () => {
    const unique = crypto.randomUUID();
    const email = `users-admin-${unique}@test.com`;
    const reg = await request(app).post("/api/v1/auth/register").send({
      organizationName: `Users Org ${unique}`,
      name: "Users Admin",
      email,
      password,
    });
    expect(reg.status).toBe(201);
    orgId = reg.body.data.user.organizationId;
    organizationIds.push(orgId);

    const login = await request(app).post("/api/v1/auth/login").send({
      organizationId: orgId,
      email,
      password,
    });
    expect(login.status).toBe(200);
    adminToken = login.body.data.accessToken;
  });

  afterAll(async () => {
    for (const organizationId of organizationIds) {
      await prisma.deadLetterJob.deleteMany({ where: { organizationId } });
      await prisma.auditLog.deleteMany({ where: { organizationId } });
      await prisma.attachment.deleteMany({ where: { organizationId } });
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

  it("creates and lists users, auto-provisions technician profile, and updates skills/coverage", async () => {
    const createTech = await request(app)
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Rohan Verma",
        email: `rohan-${crypto.randomUUID()}@haldora.test`,
        password: "Password123!",
        role: UserRole.TECHNICIAN,
      });
    expect(createTech.status).toBe(201);
    techUserId = createTech.body.data.id;

    const usersList = await request(app)
      .get("/api/v1/users?role=TECHNICIAN")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(usersList.status).toBe(200);
    expect(usersList.body.data).toHaveLength(1);

    const techList = await request(app)
      .get("/api/v1/technicians")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(techList.status).toBe(200);
    expect(techList.body.data).toHaveLength(1);
    techProfileId = techList.body.data[0].id;

    const prop = await request(app)
      .post("/api/v1/properties")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "Emerald Wing", address: "Pune" });
    propertyId = prop.body.data.id;

    const unit = await request(app)
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ propertyId, label: "E-101", floor: 1 });
    unitId = unit.body.data.id;

    const updatedUnit = await request(app)
      .patch(`/api/v1/units/${unitId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ floor: 2 });
    expect(updatedUnit.status).toBe(200);
    expect(updatedUnit.body.data.floor).toBe(2);

    const resident = await request(app)
      .post("/api/v1/residents")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ unitId, name: "Neha Joshi", email: "neha@haldora.test" });
    expect(resident.status).toBe(201);

    const updatedResident = await request(app)
      .patch(`/api/v1/residents/${resident.body.data.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ phone: "+91-9999900000" });
    expect(updatedResident.status).toBe(200);
    expect(updatedResident.body.data.phone).toBe("+91-9999900000");

    const skill = await request(app)
      .post("/api/v1/skills")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "Electrical" });
    skillId = skill.body.data.id;

    // PUT & DELETE skills and properties
    const putSkills = await request(app)
      .put(`/api/v1/technicians/${techProfileId}/skills`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ skillIds: [skillId] });
    expect(putSkills.status).toBe(200);
    expect(putSkills.body.data.skills).toHaveLength(1);

    const putProps = await request(app)
      .put(`/api/v1/technicians/${techProfileId}/properties`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ propertyIds: [propertyId] });
    expect(putProps.status).toBe(200);
    expect(putProps.body.data.properties).toHaveLength(1);

    const getTech = await request(app)
      .get(`/api/v1/technicians/${techProfileId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(getTech.status).toBe(200);
    expect(getTech.body.data.user.id).toBe(techUserId);

    const delSkill = await request(app)
      .delete(`/api/v1/technicians/${techProfileId}/skills/${skillId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(delSkill.status).toBe(200);
    expect(delSkill.body.data.skills).toHaveLength(0);

    const delProp = await request(app)
      .delete(`/api/v1/technicians/${techProfileId}/properties/${propertyId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(delProp.status).toBe(200);
    expect(delProp.body.data.properties).toHaveLength(0);
  });

  it("processes thumbnail generation idempotently without duplicating work on worker restart", async () => {
    const ticket = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ title: "Worker idempotency test", description: "Checking restart safety" });
    const ticketId = ticket.body.data.id as string;

    const adminUser = await prisma.user.findFirstOrThrow({
      where: { organizationId: orgId, role: UserRole.ORGANIZATION_ADMIN },
    });

    const pngBuffer = await sharp({
      create: { width: 200, height: 200, channels: 3, background: { r: 10, g: 120, b: 90 } },
    })
      .png()
      .toBuffer();

    const attachmentId = crypto.randomUUID();
    const storageKey = `tenants/${orgId}/tickets/${ticketId}/${attachmentId}.png`;
    await putObjectBuffer(storageKey, pngBuffer, "image/png");

    await prisma.attachment.create({
      data: {
        id: attachmentId,
        organizationId: orgId,
        ticketId,
        uploadedById: adminUser.id,
        originalFileName: "worker-test.png",
        storageKey,
        contentType: "image/png",
        sizeBytes: pngBuffer.length,
        status: "PROCESSING",
      },
    });

    const firstRun = await processThumbnailJob({
      organizationId: orgId,
      ticketId,
      attachmentId,
      storageKey,
    });
    expect(firstRun.skipped).toBe(false);
    expect(firstRun.thumbnailKey).toBeTruthy();

    // Second run simulating worker restart / duplicate delivery must skip cleanly
    const secondRun = await processThumbnailJob({
      organizationId: orgId,
      ticketId,
      attachmentId,
      storageKey,
    });
    expect(secondRun.skipped).toBe(true);
    expect(secondRun.thumbnailKey).toBe(firstRun.thumbnailKey);
  });
});
