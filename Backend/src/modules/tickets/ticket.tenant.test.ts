
import request from "supertest";
import { describe, it, expect } from "vitest";
import app from "../../app";

describe("Ticket tenant isolation", () => {
  it("should prevent Organization A from accessing Organization B's ticket", async () => {
    const uniqueId = crypto.randomUUID();

    // Register Organization A
    const orgARegister = await request(app)
      .post("/api/v1/auth/register")
      .send({
        organizationName: `Org A ${uniqueId}`,
        name: "Admin A",
        email: `adminA-${uniqueId}@example.com`,
        password: "TestPassword123",
      });

    expect(orgARegister.status).toBe(201);

    const orgAId = orgARegister.body.data.user.organizationId;

    // Register Organization B
    const orgBRegister = await request(app)
      .post("/api/v1/auth/register")
      .send({
        organizationName: `Org B ${uniqueId}`,
        name: "Admin B",
        email: `adminB-${uniqueId}@example.com`,
        password: "TestPassword123",
      });

    expect(orgBRegister.status).toBe(201);

    const orgBId = orgBRegister.body.data.user.organizationId;

    // Login Organization A
    const orgALogin = await request(app)
      .post("/api/v1/auth/login")
      .send({
        organizationId: orgAId,
        email: `adminA-${uniqueId}@example.com`,
        password: "TestPassword123",
      });

    expect(orgALogin.status).toBe(200);

    const orgAToken = orgALogin.body.data.accessToken;

    // Login Organization B
    const orgBLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({
        organizationId: orgBId,
        email: `adminB-${uniqueId}@example.com`,
        password: "TestPassword123",
      });

    expect(orgBLogin.status).toBe(200);

    const orgBToken = orgBLogin.body.data.accessToken;

    // Organization B creates a ticket
    const ticketResponse = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${orgBToken}`)
      .send({
        title: "Organization B private ticket",
        description: "This ticket belongs only to Organization B.",
      });

    expect(ticketResponse.status).toBe(201);

    const ticketId = ticketResponse.body.data.id;

    // Organization A attempts to access Organization B's ticket
    const accessAttempt = await request(app)
      .get(`/api/v1/tickets/${ticketId}`)
      .set("Authorization", `Bearer ${orgAToken}`);

    // The ticket must not be accessible to Organization A
    expect(accessAttempt.status).toBe(404);
    expect(accessAttempt.body.error.message).toBe("Ticket not found.");
  });
});
