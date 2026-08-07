"use strict";
// ─── SmartLeads BI — Standalone Backend Harness ────────────────────
// A zero-framework Node HTTP server that runs the exact same backend
// logic as the Next.js app (src/app/api/** + src/lib/**), but:
//   - without Next.js (plain http module)
//   - without the database (in-memory test store, src/db.js)
//   - without the ML/AI model (factor-only scoring, src/scoring.js)
// It also serves the included test frontend (frontend/index.html) so the
// whole backend can be demonstrated with a real browser.

const http = require("http");
const fs = require("fs");
const path = require("path");

// ─── Minimal .env loader (no external dependency) ──────────────────
(function loadEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
})();

// Production requires JWT_SECRET (src/encryption.js throws without it).
// For a local test harness we default to a dev secret with a warning.
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = "smartleads-standalone-demo-secret";
  console.warn("[server] JWT_SECRET not set — using dev default. Production requires it.");
}

const PORT = Number(process.env.PORT) || 4010;
const MAX_BODY_BYTES = 12 * 1024 * 1024;

const auth = require("./routes/auth");
const leads = require("./routes/leads");
const approvals = require("./routes/approvals");
const chat = require("./routes/chat");
const events = require("./routes/events");
const keys = require("./routes/keys");
const liveFeed = require("./routes/live-feed");
const marketing = require("./routes/marketing");
const mockSocial = require("./routes/mock-social");
const reviewsGenerate = require("./routes/reviews-generate");
const seed = require("./routes/seed");
const socialAnalytics = require("./routes/social-analytics");
const upload = require("./routes/upload");
const competitorReviews = require("./routes/competitor-reviews");

// ─── Route table (mirrors src/app/api/**) ──────────────────────────
// match(pathname) -> null | { id }   (params captured by the handler)
const routes = [
  { method: "POST", match: (p) => (p === "/api/auth/login" ? {} : null), handler: auth.login },
  { method: "POST", match: (p) => (p === "/api/auth/register" ? {} : null), handler: auth.register },
  { method: "GET", match: (p) => (p === "/api/auth/me" ? {} : null), handler: auth.me },
  { method: "POST", match: (p) => (p === "/api/auth/logout" ? {} : null), handler: auth.logout },
  { method: "GET", match: (p) => (p === "/api/leads" ? {} : null), handler: leads.list },
  { method: "DELETE", match: (p) => (p === "/api/leads" ? {} : null), handler: leads.remove },
  { method: "PATCH", match: (p) => (p === "/api/leads" ? {} : null), handler: leads.patch },
  { method: "GET", match: (p) => (p === "/api/approvals" ? {} : null), handler: approvals.list },
  { method: "POST", match: (p) => (p === "/api/approvals" ? {} : null), handler: approvals.create },
  { method: "POST", match: (p) => (p === "/api/chat" ? {} : null), handler: chat.post },
  { method: "GET", match: (p) => (p === "/api/events" ? {} : null), handler: events.get },
  { method: "GET", match: (p) => (p === "/api/keys" ? {} : null), handler: keys.list },
  { method: "POST", match: (p) => (p === "/api/keys" ? {} : null), handler: keys.create },
  { method: "DELETE", match: (p) => (/^\/api\/keys\/([^/]+)$/.exec(p) ? { id: /^\/api\/keys\/([^/]+)$/.exec(p)[1] } : null), handler: keys.remove },
  { method: "PATCH", match: (p) => (/^\/api\/keys\/([^/]+)$/.exec(p) ? { id: /^\/api\/keys\/([^/]+)$/.exec(p)[1] } : null), handler: keys.patch },
  { method: "GET", match: (p) => (p === "/api/live-feed" ? {} : null), handler: liveFeed.get },
  { method: "POST", match: (p) => (p === "/api/marketing" ? {} : null), handler: marketing.post },
  { method: "GET", match: (p) => (p === "/api/mock-social" ? {} : null), handler: mockSocial.list },
  { method: "POST", match: (p) => (p === "/api/mock-social" ? {} : null), handler: mockSocial.post },
  { method: "POST", match: (p) => (p === "/api/reviews/generate" ? {} : null), handler: reviewsGenerate.post },
  { method: "POST", match: (p) => (p === "/api/seed" ? {} : null), handler: seed.post },
  { method: "GET", match: (p) => (p === "/api/social-analytics" ? {} : null), handler: socialAnalytics.get },
  { method: "POST", match: (p) => (p === "/api/social-analytics" ? {} : null), handler: socialAnalytics.post },
  { method: "POST", match: (p) => (p === "/api/upload" ? {} : null), handler: upload.post },
  { method: "POST", match: (p) => (p === "/api/competitor-reviews" ? {} : null), handler: competitorReviews.post },
];

// ─── Helpers ───────────────────────────────────────────────────────

function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key) cookies[key] = decodeURIComponent(value);
  }
  return cookies;
}

function parseQuery(url) {
  const query = {};
  if (url.search) {
    for (const [k, v] of new URLSearchParams(url.search)) {
      query[k] = v;
    }
  }
  return query;
}

function parseMultipart(buffer, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  const boundary = (m && (m[1] || m[2])) || "";
  const delimiter = Buffer.from(`--${boundary}`);

  const parts = [];
  let idx = buffer.indexOf(delimiter);
  while (idx !== -1) {
    const next = buffer.indexOf(delimiter, idx + delimiter.length);
    if (next === -1) break;

    let chunk = buffer.slice(idx + delimiter.length, next);
    // strip leading CRLF
    if (chunk[0] === 0x0d && chunk[1] === 0x0a) chunk = chunk.slice(2);
    // strip trailing CRLF
    if (chunk.length >= 2 && chunk[chunk.length - 2] === 0x0d && chunk[chunk.length - 1] === 0x0a) {
      chunk = chunk.slice(0, chunk.length - 2);
    }

    const headerEnd = chunk.indexOf(Buffer.from("\r\n\r\n"));
    if (headerEnd === -1) break;

    const headerBuf = chunk.slice(0, headerEnd).toString("utf8");
    const data = chunk.slice(headerEnd + 4);

    const nameM = /name="([^"]+)"/.exec(headerBuf);
    const filenameM = /filename="([^"]+)"/.exec(headerBuf);
    if (nameM) {
      parts.push({ name: nameM[1], filename: filenameM ? filenameM[1] : null, data });
    }

    idx = next;
  }
  return parts;
}

function sendJson(res, status, obj, headers, cookies) {
  const merged = { "Content-Type": "application/json", ...(headers || {}) };
  if (Array.isArray(cookies) && cookies.length > 0) {
    merged["Set-Cookie"] = cookies.map(serializeCookie);
  }
  res.writeHead(status, merged);
  res.end(JSON.stringify(obj));
}

function serializeCookie({ name, value, maxAge, httpOnly, sameSite, secure, path: cookiePath }) {
  let str = `${name}=${encodeURIComponent(value)}`;
  if (maxAge !== undefined) str += `; Max-Age=${maxAge}`;
  if (httpOnly) str += "; HttpOnly";
  if (sameSite) str += `; SameSite=${sameSite}`;
  if (secure) str += "; Secure";
  if (cookiePath) str += `; Path=${cookiePath}`;
  return str;
}

// ─── Request context builder ───────────────────────────────────────

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error("Payload too large"), { statusCode: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// ─── HTTP server ───────────────────────────────────────────────────

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;

    // Serve the test frontend for GET requests to non-API paths
    if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
      const file = path.join(__dirname, "frontend", "index.html");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(fs.readFileSync(file));
      return;
    }

    const contentType = req.headers["content-type"] || "";
    let rawBody = Buffer.alloc(0);
    if (req.method !== "GET" && req.method !== "HEAD") {
      rawBody = await readBody(req);
    }

    const body = {};
    let files = {};
    if (contentType.startsWith("multipart/form-data")) {
      const parts = parseMultipart(rawBody, contentType);
      for (const part of parts) {
        if (part.filename) {
          files[part.name] = { name: part.filename, size: part.data.length, buffer: part.data };
        } else {
          body[part.name] = part.data.toString("utf8");
        }
      }
    } else if (contentType.startsWith("application/json")) {
      try {
        Object.assign(body, rawBody.length ? JSON.parse(rawBody.toString("utf8")) : {});
      } catch {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid JSON body" }));
        return;
      }
    } else if (contentType.startsWith("application/x-www-form-urlencoded")) {
      for (const [k, v] of new URLSearchParams(rawBody.toString("utf8"))) body[k] = v;
    }

    const ctx = {
      method: req.method,
      pathname,
      query: parseQuery(url),
      headers: req.headers,
      cookies: parseCookies(req.headers.cookie),
      body,
      files,
    };

    const route = routes.find((r) => r.method === req.method && r.match(pathname));
    if (!route) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
      return;
    }

    const params = route.match(pathname) || {};
    const result = await route.handler(ctx, res, params);

    if (result === null) return; // handler wrote its own response (SSE)

    const resp = result || { status: 500, json: { error: "No response from handler" } };
    sendJson(res, resp.status || 500, resp.json || {}, resp.headers, resp.cookies);
  } catch (error) {
    const status = error.statusCode || 500;
    if (!res.headersSent) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: error.message || "Internal server error" }));
    } else {
      res.end();
    }
  }
});

server.on("error", (err) => {
  console.error(`[server] Failed to start on port ${PORT}:`, err.message);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log("SmartLeads BI — standalone backend harness");
  console.log(`  API + test frontend : http://localhost:${PORT}`);
  console.log(`  OpenRouter key      : ${process.env.OPENROUTER_API_KEY ? "configured" : "NOT set (AI endpoints use deterministic fallbacks)"}`);
  console.log(`  Data layer          : in-memory test store (resets on restart)`);
  console.log(`  ML/AI model         : disabled (factor-only scoring, base score 50.0)`);
});
