import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

const API_BASE = process.env.E2E_API_URL || "http://localhost:5000";

test("administrator can sign in, create a ticket, run full lifecycle, Haldora reopen, comments and view admin audit", async ({
  page,
  request,
}) => {
  const unique = randomUUID();
  const email = `e2e-${unique}@deskops.test`;
  const password = "DeskOps-E2E-2026!";
  const title = `E2E maintenance request ${unique.slice(0, 8)}`;

  const registration = await request.post(`${API_BASE}/api/v1/auth/register`, {
    data: {
      organizationName: `E2E Organisation ${unique}`,
      name: "Playwright Administrator",
      email,
      password,
    },
  });

  const registrationText = await registration.text();
  expect(registration.status(), registrationText).toBe(201);
  const orgId = JSON.parse(registrationText).data.user.organizationId as string;

  await page.goto("/login");

  await page.getByLabel("Organisation").fill(orgId);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("heading", { name: "Tickets" })).toBeVisible();

  // Create a technician user via Admin UI
  await page.getByRole("link", { name: "Technicians & Users" }).click();
  await expect(
    page.getByRole("heading", { name: "Technicians, Skills & Users" }),
  ).toBeVisible();
  await page.getByLabel("User name").fill("Field Tech E2E");
  await page.getByLabel("User email").fill(`tech-${unique}@deskops.test`);
  await page.getByLabel("Temporary password").fill("TechPassword123!");
  await page.getByRole("button", { name: "Create user" }).click();
  await expect(page.getByText("Field Tech E2E").first()).toBeVisible();

  // Create a ticket
  await page.getByRole("link", { name: "Tickets" }).click();
  await page.getByRole("link", { name: "New ticket" }).click();
  await page.getByLabel("Title").fill(title);
  await page
    .getByLabel("Description")
    .fill("Water is leaking beneath the kitchen sink.");
  await page.getByLabel("Priority").selectOption("HIGH");
  await page.getByRole("button", { name: "Create ticket" }).click();

  await expect(page.getByText("Ticket created.")).toBeVisible();
  await expect(page.getByRole("link", { name: title })).toBeVisible();

  // Open Ticket Detail
  await page.getByRole("link", { name: title }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  // Triage -> Assign -> In Progress -> Resolved
  await page.getByRole("button", { name: "Move to Triaged" }).click();
  await expect(page.getByText("Status updated to Triaged.")).toBeVisible();

  await page.getByLabel("Assign technician").selectOption({ label: "Field Tech E2E" });
  await page.getByRole("button", { name: "Assign technician" }).click();
  await expect(page.getByText("Technician assigned successfully.")).toBeVisible();

  await page.getByRole("button", { name: "Move to In progress" }).click();
  await expect(page.getByText("Status updated to In progress.")).toBeVisible();

  await page.getByRole("button", { name: "Move to Resolved" }).click();
  await expect(page.getByText("Status updated to Resolved.")).toBeVisible();

  // Haldora Suites 7-day Reopen flow with mandatory reason code
  await page.getByRole("button", { name: /Reopen ticket/i }).click();
  await page.getByLabel("Reopen reason").selectOption("ISSUE_NOT_FIXED");
  await page.getByRole("button", { name: "Confirm reopen" }).click();
  await expect(
    page.getByText("Ticket reopened under Haldora Suites 7-day policy."),
  ).toBeVisible();

  // Add a public comment and an internal staff note
  await page.getByLabel("Add a comment").fill("Checking valve replacement now.");
  await page.getByRole("button", { name: "Post comment" }).click();
  await expect(page.getByText("Checking valve replacement now.")).toBeVisible();

  await page.getByRole("button", { name: "Internal staff note" }).click();
  await page.getByLabel("Add a comment").fill("Internal note: order spare gasket.");
  await page.getByRole("button", { name: "Post internal note" }).click();
  await expect(page.getByText("Internal note: order spare gasket.")).toBeVisible();

  // Verify Admin Audit view records activity
  await page.getByRole("link", { name: "Audit & Jobs" }).click();
  await expect(
    page.getByRole("heading", { name: "Audit Log & Dead-Letter Jobs" }),
  ).toBeVisible();
  await expect(page.getByText("TICKET_CREATED").first()).toBeVisible();
});
