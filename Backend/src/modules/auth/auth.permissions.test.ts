import request from "supertest";
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import app from "../../app";
import prisma from "../../config/database";
describe("Auth /me permissions (NFR-02)", () => {
  const password = "TestPassword123";
  const uniqueId = crypto.randomUUID();
  let organizationId: string;
  const users = {
    admin: {
      name: "Auth Test Admin",
      email: `auth-admin-${uniqueId}@test.com`,
      role: UserRole.ORGANIZATION_ADMIN,
      token: "",
    },
    serviceDesk: {
      name: "Auth Test Service Desk",
      email: `auth-service-${uniqueId}@test.com`,
      role: UserRole.SERVICE_DESK,
      token: "",
    },
    technician: {
      name: "Auth Test Technician",
      email: `auth-technician-${uniqueId}@test.com`,
      role: UserRole.TECHNICIAN,
      token: "",
    },
    resident: {
      name: "Auth Test Resident",
      email: `auth-resident-${uniqueId}@test.com`,
      role: UserRole.RESIDENT,
      token: "",
    },
  };
  beforeAll(async () => {
    const registration = await request(app)
      .post("/api/v1/auth/register")
      .send({
        organizationName: `Auth Test Org ${uniqueId}`,
        name: "Auth Test Organization Admin",
        email: `auth-org-admin-${uniqueId}@test.com`,
        password,
      });
    expect(registration.status).toBe(201);
    organizationId = registration.body.data.user.organizationId;
    const passwordHash = await bcrypt.hash(password, 12);

    for (const user of Object.values(users)) {
      const created = await prisma.user.create({
        data: {
          organizationId,
          name: user.name,
          email: user.email,
          passwordHash,
          role: user.role,
        },
      });
      const login = await request(app)
        .post("/api/v1/auth/login")
        .send({
          organizationId,
          email: user.email,
          password,
        });
      expect(login.status).toBe(200);
      user.token = login.body.data.accessToken;
    }
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { organizationId } });
    await prisma.organization.delete({
      where: { id: organizationId },
    });
  });
  it.each(Object.entries(users))(
    "%s can access /me and receives their own profile",
    async (_role, user) => {
      const response = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${user.token}`);
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.user).toMatchObject({
        name: user.name,
        email: user.email,
        role: user.role,
        organizationId,
      });
      expect(response.body.data.user).not.toHaveProperty("passwordHash");
    },
  );
  it("denies access when the authorization token is missing", async () => {
    const response = await request(app).get("/api/v1/auth/me");
    expect(response.status).toBe(401);
  });
  it("denies access when the authorization token is invalid", async () => {
    const response = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", "Bearer invalid-token");
    expect(response.status).toBe(401);
  });
});



