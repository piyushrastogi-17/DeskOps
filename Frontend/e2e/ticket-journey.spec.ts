import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("administrator can sign in and create a ticket", async ({
  page,
  request,
}) => {
  const unique = randomUUID();
  const email = `e2e-${unique}@deskops.test`;
  const password = "DeskOps-E2E-2026!";
  const title = `E2E maintenance request ${unique}`;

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

  await page.goto("/login");

  await page.getByLabel("Organisation").fill(
    JSON.parse(registrationText).data.user.organizationId,
  );
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);

  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(
    page.getByRole("heading", { name: "Tickets" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "New ticket" }).click();

  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Description").fill(
    "Water is leaking beneath the kitchen sink.",
  );
  await page.getByLabel("Priority").selectOption("HIGH");

  await page.getByRole("button", { name: "Create ticket" }).click();

  await expect(page.getByText("Ticket created.")).toBeVisible();
  await expect(page.getByRole("cell", { name: title })).toBeVisible();
});