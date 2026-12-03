import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../../app";
import prisma from "../../config/database";
import {
  createTestOrganization,
  deleteTestOrganization,
  type TestOrganization,
  type TestUser,
} from "../tickets/ticket.test-helpers";

describe("Technician list", () => {
  let org: TestOrganization;
  let otherOrg: TestOrganization;

  beforeAll(async () => {
    org = await createTestOrganization();
    otherOrg = await createTestOrganization();

    await prisma.user.create({
      data: {
        organizationId: org.id,
        name: "Inactive Technician",
        email: `${crypto.randomUUID()}@example.com`,
        passwordHash: "test-only-hash",
        role: "TECHNICIAN",
        isActive: false,
      },
    });
  });

  afterAll(async () => {
    if (org) await deleteTestOrganization(org.id);
    if (otherOrg) await deleteTestOrganization(otherOrg.id);
  });

  const list = (user: TestUser, query = "?role=TECHNICIAN") =>
    request(app)
      .get(`/api/v1/users${query}`)
      .set("Authorization", `Bearer ${user.token}`);

  it.each(["staff", "admin"] as const)(
    "gives %s the active technicians of their own organisation, names only",
    async (person) => {
      const response = await list(org[person]);

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual([
        { id: org.otherTechnician.id, name: "Other Technician" },
        { id: org.technician.id, name: "Technician" },
      ]);
    },
  );

  it.each(["technician", "resident"] as const)("refuses %s", async (person) => {
    expect((await list(org[person])).status).toBe(403);
  });

  it.each(["", "?role=RESIDENT"])("rejects the query '%s'", async (query) => {
    expect((await list(org.admin, query)).status).toBe(400);
  });
});
