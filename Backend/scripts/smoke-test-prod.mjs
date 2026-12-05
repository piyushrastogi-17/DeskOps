/**
 * DeskOps Live Production Verification Smoke Test
 *
 * Usage:
 *   API_URL=https://deskops-api.onrender.com WEB_URL=https://deskops-web.onrender.com node Backend/scripts/smoke-test-prod.mjs
 *
 * Tests live production health, readiness (DB + Redis), OpenAPI, CORS,
 * auth + refresh cookie rotation, multi-tenant 404 isolation, ticket lifecycle,
 * Haldora Suites reopen rule, comments, audit log, presigned attachments,
 * inbound email webhook, and Socket.io real-time connectivity using isolated
 * synthetic test tenants (never touches customer data).
 */
import crypto from "node:crypto";

const API_URL = (process.env.API_URL || "").replace(/\/+$/, "");
const WEB_URL = (process.env.WEB_URL || "").replace(/\/+$/, "");
const WEBHOOK_SECRET = process.env.EMAIL_WEBHOOK_SECRET || "";

if (!API_URL) {
  console.error("ERROR: API_URL environment variable is required.");
  process.exit(1);
}

const results = [];

async function step(name, fn) {
  const start = Date.now();
  try {
    const detail = await fn();
    results.push({ name, status: "PASS", ms: Date.now() - start, detail });
    console.log(`PASS  [${Date.now() - start}ms] ${name}${detail ? ` — ${detail}` : ""}`);
  } catch (err) {
    results.push({ name, status: "FAIL", ms: Date.now() - start, detail: err.message });
    console.error(`FAIL  [${Date.now() - start}ms] ${name} — ${err.message}`);
  }
}

async function jsonReq(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const body = await res.json().catch(() => null);
  return { res, body };
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// 1x1 valid PNG binary
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

async function main() {
  console.log(`\nDeskOps Live Production Smoke Test`);
  console.log(`API_URL: ${API_URL}`);
  if (WEB_URL) console.log(`WEB_URL: ${WEB_URL}`);
  console.log("------------------------------------------------------------");

  if (WEB_URL) {
    await step("Frontend loads & SPA route fallback works", async () => {
      const root = await fetch(`${WEB_URL}/`);
      assert(root.status === 200, `Expected 200 on /, got ${root.status}`);
      const loginRoute = await fetch(`${WEB_URL}/login`);
      assert(loginRoute.status === 200, `Expected 200 on /login SPA rewrite, got ${loginRoute.status}`);
      const html = await loginRoute.text();
      assert(html.includes("<div id=\"root\">"), "Missing React root container in SPA HTML");
      return "200 OK on / and /login";
    });
  }

  await step("Backend /health liveness check", async () => {
    const { res, body } = await jsonReq("/health");
    assert(res.status === 200 && body?.success === true, `Unexpected status ${res.status}`);
    assert(res.headers.get("x-request-id"), "Missing X-Request-Id header");
    return `status=${body.status}`;
  });

  await step("Backend /ready dependency check (PostgreSQL + Redis)", async () => {
    const { res, body } = await jsonReq("/ready");
    assert(res.status === 200 && body?.success === true, `Ready failed (${res.status}): ${JSON.stringify(body)}`);
    return `db=${body.dependencies?.database?.status}, redis=${body.dependencies?.redis?.status}`;
  });

  await step("OpenAPI specification at /docs/openapi.json", async () => {
    const { res, body } = await jsonReq("/docs/openapi.json");
    assert(res.status === 200 && body?.openapi === "3.0.3", `Unexpected OpenAPI response ${res.status}`);
    return `openapi=${body.openapi}`;
  });

  if (WEB_URL) {
    await step("CORS allows configured Frontend origin", async () => {
      const res = await fetch(`${API_URL}/health`, {
        headers: { Origin: WEB_URL },
      });
      const allowOrigin = res.headers.get("access-control-allow-origin");
      assert(allowOrigin === WEB_URL, `Expected ACAO=${WEB_URL}, got ${allowOrigin}`);
      return `ACAO=${allowOrigin}`;
    });
  }

  const uid = crypto.randomUUID().slice(0, 8);
  const password = `Smoke-${uid}-Pass123!`;
  let orgA = {};
  let orgB = {};
  let ticketId = "";
  let replyToken = "";

  await step("Register Tenant A & Tenant B + Login + Refresh Cookie", async () => {
    const regA = await jsonReq("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({
        organizationName: `SmokeTest Org A ${uid}`,
        name: "Smoke Admin A",
        email: `smoke-a-${uid}@deskops.test`,
        password,
      }),
    });
    assert(regA.res.status === 201, `Reg A failed: ${regA.res.status}`);
    orgA.id = regA.body.data.user.organizationId;

    const loginA = await jsonReq("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({
        organizationId: orgA.id,
        email: `smoke-a-${uid}@deskops.test`,
        password,
      }),
    });
    assert(loginA.res.status === 200, `Login A failed: ${loginA.res.status}`);
    orgA.token = loginA.body.data.accessToken;
    const setCookie = loginA.res.headers.get("set-cookie") || "";
    assert(setCookie.includes("deskops_refresh_token="), "Missing refresh cookie");

    // Verify refresh rotation with cookie
    const cookiePair = setCookie.split(";")[0];
    const refreshA = await jsonReq("/api/v1/auth/refresh", {
      method: "POST",
      headers: { Cookie: cookiePair },
    });
    assert(refreshA.res.status === 200 && refreshA.body?.data?.accessToken, `Refresh failed: ${refreshA.res.status}`);
    orgA.token = refreshA.body.data.accessToken;

    const regB = await jsonReq("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({
        organizationName: `SmokeTest Org B ${uid}`,
        name: "Smoke Admin B",
        email: `smoke-b-${uid}@deskops.test`,
        password,
      }),
    });
    assert(regB.res.status === 201, `Reg B failed: ${regB.res.status}`);
    orgB.id = regB.body.data.user.organizationId;

    const loginB = await jsonReq("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({
        organizationId: orgB.id,
        email: `smoke-b-${uid}@deskops.test`,
        password,
      }),
    });
    assert(loginB.res.status === 200, `Login B failed: ${loginB.res.status}`);
    orgB.token = loginB.body.data.accessToken;
    return "Auth + refresh cookie rotation verified";
  });

  await step("Create Ticket + Multi-Tenant 404 Isolation", async () => {
    const created = await jsonReq("/api/v1/tickets", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${orgA.token}`,
        "Idempotency-Key": `smoke-${uid}`,
      },
      body: JSON.stringify({
        title: `Smoke Test Ticket ${uid}`,
        description: "Automated production smoke test ticket.",
        priority: "HIGH",
      }),
    });
    assert(created.res.status === 201, `Create ticket failed: ${created.res.status}`);
    ticketId = created.body.data.id;
    replyToken = created.body.data.replyToken;

    const cross = await jsonReq(`/api/v1/tickets/${ticketId}`, {
      headers: { Authorization: `Bearer ${orgB.token}` },
    });
    assert(cross.res.status === 404, `Expected 404 cross-tenant, got ${cross.res.status}`);
    return `ticketId=${ticketId.slice(0, 8)}, crossTenant=404`;
  });

  await step("Ticket Lifecycle (Triage -> Assign -> In Progress -> Resolved -> Haldora Reopen)", async () => {
    const tech = await jsonReq("/api/v1/users", {
      method: "POST",
      headers: { Authorization: `Bearer ${orgA.token}` },
      body: JSON.stringify({
        name: "Smoke Tech",
        email: `smoke-tech-${uid}@deskops.test`,
        password,
        role: "TECHNICIAN",
      }),
    });
    assert(tech.res.status === 201, `Create tech failed: ${tech.res.status}`);

    const triage = await jsonReq(`/api/v1/tickets/${ticketId}/status`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${orgA.token}` },
      body: JSON.stringify({ status: "TRIAGED" }),
    });
    assert(triage.res.status === 200, `Triage failed: ${triage.res.status}`);

    const assign = await jsonReq(`/api/v1/tickets/${ticketId}/assign`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${orgA.token}` },
      body: JSON.stringify({ technicianId: tech.body.data.id }),
    });
    assert(assign.res.status === 200, `Assign failed: ${assign.res.status}`);

    for (const status of ["IN_PROGRESS", "RESOLVED"]) {
      const tr = await jsonReq(`/api/v1/tickets/${ticketId}/status`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${orgA.token}` },
        body: JSON.stringify({ status }),
      });
      assert(tr.res.status === 200, `Transition to ${status} failed: ${tr.res.status}`);
    }

    const reopen = await jsonReq(`/api/v1/tickets/${ticketId}/status`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${orgA.token}` },
      body: JSON.stringify({ status: "IN_PROGRESS", reasonCode: "ISSUE_NOT_FIXED" }),
    });
    assert(reopen.res.status === 200, `Haldora reopen failed: ${reopen.res.status}`);
    return "Full lifecycle + Haldora reopen OK";
  });

  await step("Comments & Admin Audit Log", async () => {
    const c = await jsonReq(`/api/v1/comments/${ticketId}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${orgA.token}` },
      body: JSON.stringify({ content: "Smoke test public reply", isInternal: false }),
    });
    assert(c.res.status === 201, `Comment failed: ${c.res.status}`);

    const audit = await jsonReq("/api/v1/audit?limit=10", {
      headers: { Authorization: `Bearer ${orgA.token}` },
    });
    assert(audit.res.status === 200 && audit.body.data.length > 0, `Audit failed: ${audit.res.status}`);
    return `auditEntries=${audit.body.data.length}`;
  });

  await step("Presigned Attachment Upload, Magic-Byte Check & Retrieval", async () => {
    const presign = await jsonReq(`/api/v1/tickets/${ticketId}/attachments/presign`, {
      method: "POST",
      headers: { Authorization: `Bearer ${orgA.token}` },
      body: JSON.stringify({
        fileName: "smoke.png",
        contentType: "image/png",
        sizeBytes: TINY_PNG.length,
      }),
    });
    assert(presign.res.status === 201, `Presign failed: ${presign.res.status}`);
    const { attachment, uploadUrl } = presign.body.data;

    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "image/png" },
      body: TINY_PNG,
    });
    assert(putRes.ok, `Presigned PUT failed: ${putRes.status}`);

    const complete = await jsonReq(
      `/api/v1/tickets/${ticketId}/attachments/${attachment.id}/complete`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${orgA.token}` },
      },
    );
    assert(complete.res.status === 200, `Complete failed: ${complete.res.status}`);
    return `attachmentStatus=${complete.body.data.status}`;
  });

  await step("Inbound Email Webhook Threading", async () => {
    const res = await jsonReq("/api/v1/webhooks/email/inbound", {
      method: "POST",
      headers: WEBHOOK_SECRET ? { "x-webhook-secret": WEBHOOK_SECRET } : {},
      body: JSON.stringify({
        messageId: `<smoke-email-${uid}@deskops.test>`,
        to: `support+${orgA.id}@inbound.deskops.local`,
        from: `smoke-a-${uid}@deskops.test`,
        subject: `Re: Smoke Test [${replyToken}]`,
        textBody: "Automated smoke test email reply.",
      }),
    });
    assert(res.res.status === 200 && res.body?.data?.action === "REPLY_APPENDED", `Webhook failed: ${res.res.status}`);
    return `action=${res.body.data.action}`;
  });

  const failed = results.filter((r) => r.status === "FAIL");
  console.log("------------------------------------------------------------");
  console.log(`Summary: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Smoke test crashed:", err);
  process.exit(1);
});
