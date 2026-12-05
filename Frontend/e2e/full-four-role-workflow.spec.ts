import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

const API_BASE = process.env.E2E_API_URL || "http://localhost:5000";
const SEEDED_ORG_ID = "8aff5921-b4fe-457b-9430-ade5aed16a76";
const SEEDED_PASSWORD = "DeskOpsSample123!";

async function signIn(
  page: Page,
  orgId: string,
  email: string,
  password: string,
) {
  await page.goto("/login");
  await page.getByLabel("Organisation").fill(orgId);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Tickets" })).toBeVisible();
}

test("all four seeded Haldora Suites role accounts can log in and view role-scoped data", async ({
  browser,
  request,
}) => {
  // Check if the local seeded organization exists; skip gracefully if running against an unseeded DB
  const probe = await request.post(`${API_BASE}/api/v1/auth/login`, {
    data: {
      organizationId: SEEDED_ORG_ID,
      email: "admin@haldora-sample.local",
      password: SEEDED_PASSWORD,
    },
  });
  test.skip(
    probe.status() !== 200,
    "Seeded Haldora Suites sample organization not present in target DB.",
  );

  const accounts = [
    { email: "admin@haldora-sample.local", roleText: "Organisation admin" },
    { email: "desk@haldora-sample.local", roleText: "Service desk" },
    { email: "tech@haldora-sample.local", roleText: "Technician" },
    { email: "resident@haldora-sample.local", roleText: "Resident" },
  ];

  for (const account of accounts) {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await signIn(page, SEEDED_ORG_ID, account.email, SEEDED_PASSWORD);
      await expect(page.getByText(account.roleText, { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  }
});

test("complete 20-step four-role workflow: org setup, ticket lifecycle, RBAC, comments, Haldora reopen & CR-1 merge", async ({
  browser,
  request,
}) => {
  const unique = randomUUID().slice(0, 8);
  const password = "DeskOps-E2E-2026!";

  const adminEmail = `admin-${unique}@haldora.test`;
  const deskEmail = `desk-${unique}@haldora.test`;
  const techEmail = `tech-${unique}@haldora.test`;
  const residentEmail = `resident-${unique}@haldora.test`;

  // Register fresh isolated tenant for deterministic end-to-end verification
  const reg = await request.post(`${API_BASE}/api/v1/auth/register`, {
    data: {
      organizationName: `Haldora E2E ${unique}`,
      name: "Admin User",
      email: adminEmail,
      password,
    },
  });
  expect(reg.status()).toBe(201);
  const orgId = (await reg.json()).data.user.organizationId as string;

  // --- 1-6. ORGANIZATION ADMIN: login, properties/units, skills/coverage, create users & ticket ---
  const adminCtx = await browser.newContext();
  const adminPage = await adminCtx.newPage();

  let mainTicketUrl = "";
  const mainTicketTitle = `Main Pipe Leak ${unique}`;
  const duplicateTicketTitle = `Duplicate Pipe Leak ${unique}`;
  const residentTicketTitle = `Resident AC Request ${unique}`;

  try {
    await signIn(adminPage, orgId, adminEmail, password);

    // Create property & unit via Properties & Units UI
    await adminPage.getByRole("link", { name: "Properties & Units" }).click();
    await adminPage.getByLabel("Property name").fill(`Tower Alpha ${unique}`);
    await adminPage.getByLabel("Property address").fill("Koregaon Park, Pune");
    await adminPage.getByRole("button", { name: "Add property" }).click();
    await expect(
      adminPage.getByRole("cell", { name: `Tower Alpha ${unique}` }),
    ).toBeVisible();

    await adminPage
      .getByLabel("Unit property")
      .selectOption({ label: `Tower Alpha ${unique}` });
    await adminPage.getByLabel("Unit label").fill("A-101");
    await adminPage.getByLabel("Floor number").fill("1");
    await adminPage.getByRole("button", { name: "Add unit" }).click();
    await expect(adminPage.getByText("A-101").first()).toBeVisible();

    // Create Service Desk, Technician & Resident users + skill & property coverage
    await adminPage.getByRole("link", { name: "Technicians & Users" }).click();
    await adminPage.getByLabel("Skill name").fill("Plumbing");
    await adminPage.getByRole("button", { name: "Add skill" }).click();
    await expect(adminPage.getByText("Plumbing").first()).toBeVisible();

    for (const u of [
      { name: "Desk Staff", email: deskEmail, role: "SERVICE_DESK" },
      { name: "Field Tech", email: techEmail, role: "TECHNICIAN" },
      { name: "Flat Resident", email: residentEmail, role: "RESIDENT" },
    ]) {
      await adminPage.getByLabel("User name").fill(u.name);
      await adminPage.getByLabel("User email").fill(u.email);
      await adminPage.getByLabel("Temporary password").fill(password);
      await adminPage.getByLabel("User role").selectOption(u.role);
      await adminPage.getByRole("button", { name: "Create user" }).click();
      await expect(adminPage.getByText(u.email).first()).toBeVisible();
    }

    // Grant Field Tech the Plumbing skill and Tower Alpha property coverage
    const plumbingCheckbox = adminPage.getByLabel("Plumbing");
    await plumbingCheckbox.click();
    await expect(plumbingCheckbox).toBeChecked();

    const towerCheckbox = adminPage.getByLabel(`Tower Alpha ${unique}`);
    await towerCheckbox.click();
    await expect(towerCheckbox).toBeChecked();

    // Admin creates primary ticket + duplicate ticket
    await adminPage.getByRole("link", { name: "Tickets" }).click();
    await adminPage.getByRole("link", { name: "New ticket" }).click();
    await adminPage.getByLabel("Title").fill(mainTicketTitle);
    await adminPage
      .getByLabel("Description")
      .fill("Water leaking under sink in A-101.");
    await adminPage.getByLabel("Priority").selectOption("HIGH");
    await adminPage
      .getByLabel("Property (optional)")
      .selectOption({ label: `Tower Alpha ${unique}` });
    await adminPage.getByLabel("Unit (optional)").selectOption({ label: "A-101 (Floor 1)" });
    await adminPage.getByRole("button", { name: "Create ticket" }).click();
    await expect(adminPage.getByRole("link", { name: mainTicketTitle })).toBeVisible();

    await adminPage.getByRole("link", { name: "New ticket" }).click();
    await adminPage.getByLabel("Title").fill(duplicateTicketTitle);
    await adminPage
      .getByLabel("Description")
      .fill("Duplicate report of the same sink leak.");
    await adminPage.getByRole("button", { name: "Create ticket" }).click();
    await expect(
      adminPage.getByRole("link", { name: duplicateTicketTitle }),
    ).toBeVisible();

    await adminPage.getByRole("link", { name: mainTicketTitle }).click();
    mainTicketUrl = adminPage.url();
  } finally {
    await adminCtx.close();
  }

  // --- 7-9. SERVICE DESK: triage & assign to eligible technician ---
  const deskCtx = await browser.newContext();
  const deskPage = await deskCtx.newPage();
  try {
    await signIn(deskPage, orgId, deskEmail, password);
    await deskPage.getByRole("link", { name: mainTicketTitle }).click();
    await deskPage.getByRole("button", { name: "Move to Triaged" }).click();
    await expect(deskPage.getByText("Status updated to Triaged.")).toBeVisible();

    await deskPage
      .getByLabel("Assign technician")
      .selectOption({ label: "Field Tech (Plumbing)" });
    await deskPage.getByRole("button", { name: "Assign technician" }).click();
    await expect(
      deskPage.getByText("Technician assigned successfully."),
    ).toBeVisible();
  } finally {
    await deskCtx.close();
  }

  // --- 10-13. TECHNICIAN: view assigned ticket, transition statuses, add internal + public comment ---
  const techCtx = await browser.newContext();
  const techPage = await techCtx.newPage();
  try {
    await signIn(techPage, orgId, techEmail, password);
    await expect(techPage.getByRole("link", { name: mainTicketTitle })).toBeVisible();
    // Technician must NOT see unassigned duplicate ticket or New ticket link
    await expect(
      techPage.getByRole("link", { name: duplicateTicketTitle }),
    ).toHaveCount(0);
    await expect(techPage.getByRole("link", { name: "New ticket" })).toHaveCount(0);

    await techPage.getByRole("link", { name: mainTicketTitle }).click();
    await techPage.getByRole("button", { name: "Move to In progress" }).click();
    await expect(techPage.getByText("Status updated to In progress.")).toBeVisible();

    await techPage.getByRole("button", { name: "Internal staff note" }).click();
    await techPage
      .getByLabel("Add a comment")
      .fill("Internal staff note: replaced damaged washer.");
    await techPage.getByRole("button", { name: "Post internal note" }).click();
    await expect(
      techPage.getByText("Internal staff note: replaced damaged washer."),
    ).toBeVisible();

    await techPage.getByRole("button", { name: "Move to Resolved" }).click();
    await expect(techPage.getByText("Status updated to Resolved.")).toBeVisible();
  } finally {
    await techCtx.close();
  }

  // --- 14-17. RESIDENT: sees ONLY own tickets, creates ticket, blocked from admin's ticket ---
  const resCtx = await browser.newContext();
  const resPage = await resCtx.newPage();
  try {
    await signIn(resPage, orgId, residentEmail, password);
    // Resident must NOT see Admin's ticket
    await expect(resPage.getByRole("link", { name: mainTicketTitle })).toHaveCount(0);

    // Direct navigation to unauthorized ticket must show 404/not found message
    await resPage.goto(mainTicketUrl);
    await expect(
      resPage.getByText(/Ticket not found or you do not have access/i),
    ).toBeVisible();

    // Resident creates own ticket and adds public comment
    await resPage.goto("/tickets/new");
    await resPage.getByLabel("Title").fill(residentTicketTitle);
    await resPage
      .getByLabel("Description")
      .fill("Bedroom AC remote sensor not responding.");
    await resPage.getByRole("button", { name: "Create ticket" }).click();
    await expect(
      resPage.getByRole("link", { name: residentTicketTitle }),
    ).toBeVisible();

    await resPage.getByRole("link", { name: residentTicketTitle }).click();
    await resPage.getByLabel("Add a comment").fill("Resident public follow-up.");
    await resPage.getByRole("button", { name: "Post comment" }).click();
    await expect(resPage.getByText("Resident public follow-up.")).toBeVisible();
    // Resident must NOT have internal staff note toggle
    await expect(
      resPage.getByRole("button", { name: "Internal staff note" }),
    ).toHaveCount(0);
  } finally {
    await resCtx.close();
  }

  // --- 18-20. ADMIN: verify timeline, Haldora 7-day reopen, and CR-1 duplicate merge ---
  const adminCtx2 = await browser.newContext();
  const adminPage2 = await adminCtx2.newPage();
  try {
    await signIn(adminPage2, orgId, adminEmail, password);

    // Verify Haldora Suites 7-day reopen + timeline on main ticket
    await adminPage2.getByRole("link", { name: mainTicketTitle }).click();
    await expect(adminPage2.getByText("Activity timeline")).toBeVisible();
    await adminPage2.getByRole("button", { name: /Reopen ticket/i }).click();
    await adminPage2.getByLabel("Reopen reason").selectOption("ISSUE_NOT_FIXED");
    await adminPage2.getByRole("button", { name: "Confirm reopen" }).click();
    await expect(
      adminPage2.getByText("Ticket reopened under Haldora Suites 7-day policy."),
    ).toBeVisible();
    await expect(adminPage2.getByText(/ISSUE_NOT_FIXED/).first()).toBeVisible();

    // Verify CR-1 duplicate merge in UI
    await adminPage2.getByRole("link", { name: "Tickets", exact: true }).click();
    await adminPage2.getByRole("link", { name: duplicateTicketTitle }).click();
    await adminPage2.getByRole("button", { name: "Merge duplicate" }).click();
    const optionValue = await adminPage2
      .locator("#merge-original-select option")
      .evaluateAll((opts, target) => {
        const match = opts.find((o) => o.textContent?.includes(target));
        return match ? (match as HTMLOptionElement).value : "";
      }, mainTicketTitle);
    expect(optionValue).toBeTruthy();
    await adminPage2.getByLabel("Original ticket").selectOption(optionValue);
    await adminPage2.getByRole("button", { name: "Confirm merge" }).click();
    await expect(
      adminPage2.getByText(/Duplicate ticket merged and closed/i),
    ).toBeVisible();
    await expect(
      adminPage2.getByText(/This duplicate ticket was merged and closed/i),
    ).toBeVisible();
  } finally {
    await adminCtx2.close();
  }
});
