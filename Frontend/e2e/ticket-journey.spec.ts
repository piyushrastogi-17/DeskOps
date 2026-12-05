import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("administrator can sign in, create a ticket, and view its details", async ({
  page,
  request,
}) => {
  const unique = randomUUID();
  const email = `e2e-${unique}@deskops.test`;
  const password = "DeskOps-E2E-2026!";
  const title = `E2E maintenance request ${unique}`;
  const description = "Water is leaking beneath the kitchen sink.";
  const registration = await request.post(
    "http://localhost:5000/api/v1/auth/register",
    {
      data: {
        organizationName: `E2E Organisation ${unique}`,
        name: "Playwright Administrator",
        email,
        password,
      },
    },
  );
  const registrationText = await registration.text();
  expect(registration.status(), registrationText).toBe(201);
  const registrationBody = JSON.parse(registrationText);
  const organizationId = registrationBody.data.user.organizationId;
  await page.goto("/");
  await page.getByLabel("Organization ID").fill(organizationId);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Tickets" })).toBeVisible();
  await expect(page.getByText("Playwright Administrator")).toBeVisible();
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Description").fill(description);
  await page.getByLabel("Priority").selectOption("HIGH");
  await page.getByRole("button", { name: "Create ticket" }).click();
  await expect(
    page.getByRole("heading", { name: "Ticket details" }),
  ).toBeVisible();
  await expect(page.getByRole("complementary").getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("complementary").getByText(description)).toBeVisible();
  await expect(page.getByRole("complementary").getByText("Priority: HIGH")).toBeVisible();
  await expect(page.getByRole("complementary").getByText("Status: NEW")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Activity history" }),
  ).toBeVisible();
});
