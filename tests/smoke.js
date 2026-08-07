"use strict";
// ─── Smoke test for the standalone backend ─────────────────────────
// Spawns server.js on an ephemeral port and verifies every major
// endpoint. Run with:  node tests/smoke.js
// Exit code 0 = all checks passed.

const { spawn } = require("child_process");
const path = require("path");

const PORT = process.env.SMOKE_PORT || 4011;
const BASE = `http://localhost:${PORT}`;
const JWT_SECRET = "smoke-test-secret";

const results = [];
let cookie = "";

function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${detail || ""}`}`);
}

function assert(cond, detail) {
  return { pass: cond, detail };
}

async function jf(route, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.json) headers["Content-Type"] = "application/json";
  if (cookie) headers["Cookie"] = cookie;
  const res = await fetch(`${BASE}${route}`, {
    method: opts.method || "GET",
    headers,
    body: opts.json ? JSON.stringify(opts.json) : opts.body,
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const raw = await res.text();
  let body = null;
  try { body = JSON.parse(raw); } catch { body = raw; }
  return { status: res.status, body };
}

async function run() {
  const server = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    env: { ...process.env, PORT: String(PORT), JWT_SECRET, OPENROUTER_API_KEY: "" },
    stdio: "ignore",
  });

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let up = false;
  for (let i = 0; i < 40; i++) {
    try { await fetch(`${BASE}/`); up = true; break; } catch { await wait(250); }
  }
  if (!up) { console.error("Server did not start"); server.kill(); process.exit(1); }

  // 1. Auth
  let r = await jf("/api/auth/register", { method: "POST", json: { name: "Tester", email: "tester@example.com", password: "secret123" } });
  check("register returns 200", r.status === 200, `${r.status} ${JSON.stringify(r.body)}`);
  check("register sets token cookie", cookie.includes("token="), cookie);

  r = await jf("/api/auth/me");
  check("me returns the user", r.status === 200 && r.body.user && r.body.user.email === "tester@example.com", `${r.status}`);

  r = await jf("/api/auth/register", { method: "POST", json: { name: "Dup", email: "tester@example.com", password: "secret123" } });
  check("duplicate register rejected", r.status === 400, `${r.status} ${JSON.stringify(r.body)}`);

  // 2. Seed + leads
  r = await jf("/api/seed", { method: "POST" });
  check("seed returns success", r.status === 200 && r.body.success === true, `${r.status}`);

  r = await jf("/api/leads");
  check("leads list (seeded, >=5)", r.status === 200 && Array.isArray(r.body) && r.body.length >= 5, `${r.status}, ${Array.isArray(r.body) ? r.body.length : "?"} leads`);
  const leadId = Array.isArray(r.body) && r.body[0] ? r.body[0].id : null;

  r = await jf("/api/leads?priority=High");
  check("leads filter by priority", r.status === 200 && r.body.every((l) => l.priority === "High"), `${r.status}`);

  if (leadId) {
    r = await jf("/api/leads", { method: "PATCH", json: { id: leadId, contacted: true } });
    check("leads PATCH contacted", r.status === 200 && r.body.contacted === true, `${r.status}`);
  }

  r = await jf("/api/leads", { method: "GET" });
  if (leadId) {
    const rr = await jf(`/api/leads?name=${encodeURIComponent((Array.isArray(r.body) ? r.body[0] : {}).name || "")}`);
    check("leads filter by name", rr.status === 200, `${rr.status}`);
  }

  // 3. Auth guard — unauthenticated
  cookie = "";
  r = await jf("/api/leads");
  check("unauthenticated leads rejected (401)", r.status === 401, `${r.status}`);
  r = await jf("/api/chat", { method: "POST", json: { query: "hi" } });
  check("unauthenticated chat rejected (401)", r.status === 401, `${r.status}`);

  // 4. Re-login for the rest
  r = await jf("/api/auth/login", { method: "POST", json: { email: "tester@example.com", password: "secret123" } });
  check("login returns 200", r.status === 200 && r.body.token, `${r.status}`);
  check("login sets token cookie", cookie.includes("token="), cookie);

  // 5. Social → lead
  r = await jf("/api/mock-social");
  const postId = r.body && r.body.posts && r.body.posts[0] ? r.body.posts[0].id : null;
  check("mock-social posts", r.status === 200 && postId, `${r.status}`);

  r = await jf("/api/mock-social", { method: "POST", json: { postId, user: "smoke_buyer", text: "RESTOCK size 9 please, I want to buy!" } });
  check("social comment becomes scored lead", r.status === 200 && r.body.lead && r.body.lead.score !== undefined, `${r.status}`);
  check("social comment posted on feed", r.status === 200 && r.body.post && Array.isArray(r.body.post.comments), `${r.status}`);

  // 6. Live feed + approvals
  r = await jf("/api/live-feed");
  check("live-feed snapshot", r.status === 200 && r.body.stats && r.body.stats.total > 0, `${r.status}`);

  r = await jf("/api/approvals");
  check("approvals list", r.status === 200 && Array.isArray(r.body.approvals), `${r.status}`);

  r = await jf("/api/approvals", { method: "POST", json: { name: "Approved Jane", email: "jane@example.com", platform: "Instagram", source: "email", campaign: "Launch", consentPersonalInfo: true, consentSocialAnalytics: true } });
  check("approval submission creates lead+approval", r.status === 200 && r.body.approval && r.body.approval.status === "Approved", `${r.status}`);

  // 7. Upload (multipart CSV) — auto-mapped
  const csv = "name,email,platform,signals,urgency,date\nAlice Wonder,alice@example.com,Instagram,added to cart; size inquiry,high,2026-07-01\n";
  const boundary = "----smoketestboundary";
  const bodyBuf = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="leads.csv"\r\nContent-Type: text/csv\r\n\r\n`),
    Buffer.from(csv),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  r = await jf("/api/upload", {
    method: "POST",
    headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
    body: bodyBuf,
  });
  check("CSV upload auto-mapped + imported", r.status === 200 && r.body.success === true && Array.isArray(r.body.leads) && r.body.leads.length >= 1, `${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);

  // 8. Upload too-large file
  const bigBuf = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="big.csv"\r\nContent-Type: text/csv\r\n\r\n`),
    Buffer.alloc(6 * 1024 * 1024, 65),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  r = await jf("/api/upload", { method: "POST", headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` }, body: bigBuf });
  check("oversized upload rejected (413)", r.status === 413, `${r.status}`);

  // 9. Chat / marketing / reviews — deterministic fallbacks (no API key)
  r = await jf("/api/chat", { method: "POST", json: { query: "how many leads?", history: [] } });
  check("chat fallback (no key)", r.status === 200 && /API Key is missing/i.test(r.body.message || ""), `${r.status}`);

  r = await jf("/api/marketing", { method: "POST", json: { assignTasks: true } });
  check("marketing strategy fallback (no key)", r.status === 200 && typeof r.body.strategy === "string", `${r.status}`);
  check("marketing tasks assigned", Array.isArray(r.body.tasks) && r.body.tasks.length > 0, `${r.body.tasks ? r.body.tasks.length : "?"} tasks`);

  r = await jf("/api/reviews/generate", { method: "POST", json: { productName: "Smoke Test Bag", count: 4 } });
  check("reviews generate fallback", r.status === 200 && Array.isArray(r.body.reviews) && r.body.reviews.length === 4, `${r.status}`);

  r = await jf("/api/competitor-reviews", { method: "POST", json: { productName: "X", reviews: [{ rating: 4, title: "ok", body: "good" }] } });
  check("competitor analysis fallback", r.status === 200 && typeof r.body.strategy === "string", `${r.status}`);

  r = await jf("/api/social-analytics");
  check("social analytics data", r.status === 200 && r.body.followers === 28450, `${r.status}`);

  r = await jf("/api/social-analytics", { method: "POST", json: { action: "sync-leads" } });
  check("social sync-leads scores leads", r.status === 200 && r.body.success === true && r.body.count > 0, `${r.status}`);

  // 10. API keys — scoped bearer auth
  r = await jf("/api/keys", { method: "POST", json: { name: "Smoke key", scopes: ["leads:read"] } });
  check("create API key", r.status === 201 && r.body.data && r.body.data.token && r.body.data.token.startsWith("slk_"), `${r.status}`);
  const apiToken = r.body && r.body.data ? r.body.data.token : null;
  const keyId = r.body && r.body.data && r.body.data.key ? r.body.data.key.id : null;

  r = await jf("/api/keys");
  check("list API keys", r.status === 200 && Array.isArray(r.body.data), `${r.status}`);

  if (apiToken) {
    const rr = await fetch(`${BASE}/api/leads`, { headers: { Authorization: `Bearer ${apiToken}` } });
    const rrBody = await rr.json();
    check("API key bearer auth on /api/leads", rr.status === 200 && Array.isArray(rrBody), `${rr.status}`);

    const bad = await fetch(`${BASE}/api/leads`, { headers: { Authorization: "Bearer slk_invalidtoken" } });
    check("invalid API key rejected", bad.status === 401, `${bad.status}`);
  }

  if (keyId) {
    r = await jf(`/api/keys/${keyId}`, { method: "PATCH", json: { name: "Renamed" } });
    check("API key PATCH rename", r.status === 200 && r.body.data && r.body.data.name === "Renamed", `${r.status}`);

    r = await jf(`/api/keys/${keyId}`, { method: "DELETE" });
    check("API key revoke", r.status === 200, `${r.status}`);
  }

  // 11. 404
  r = await jf("/api/does-not-exist");
  check("unknown route 404", r.status === 404, `${r.status}`);

  server.kill();

  const failed = results.filter((x) => !x.ok);
  console.log("\n──────────────────────────────────────────────");
  console.log(`Result: ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log("Failed checks:");
    failed.forEach((f) => console.log(`  - ${f.name}: ${f.detail}`));
    process.exit(1);
  }
  process.exit(0);
}

run().catch((err) => {
  console.error("Smoke test crashed:", err);
  process.exit(1);
});
