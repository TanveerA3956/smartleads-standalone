"use strict";
// Adapted from src/lib/authGuard.ts.
// Production uses NextRequest/NextResponse; here we operate on a plain
// request context `ctx` with the same shape and return values.

const { verifyToken } = require("./auth");
const { validateAPIKey } = require("./apiKeys");
const { checkRateLimit } = require("./rateLimit");

function getClientIp(ctx) {
  const forwarded = ctx.headers["x-forwarded-for"];
  if (forwarded) return String(forwarded).split(",")[0].trim();
  return ctx.headers["x-real-ip"] || "unknown";
}
exports.getClientIp = getClientIp;

function enforceAuth(ctx, requiredScope) {
  let isAuthenticated = false;
  let identifier = "";
  let rateLimitConfig = { max: 120, windowMs: 60000 };

  const authHeader = ctx.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer slk_")) {
    const token = authHeader.split(" ")[1];
    const apiKey = validateAPIKey(token, requiredScope);

    if (apiKey) {
      isAuthenticated = true;
      identifier = apiKey.id;
      rateLimitConfig.max = apiKey.rateLimit || 60;
    } else {
      return { error: { status: 401, json: { error: "Invalid API key or insufficient scope" } } };
    }
  } else {
    const token = ctx.cookies.token;
    if (token) {
      const decoded = verifyToken(token);
      if (decoded) {
        isAuthenticated = true;
        identifier = decoded.id;
      }
    }
  }

  if (!isAuthenticated) {
    return { error: { status: 401, json: { error: "Not authenticated" } } };
  }

  const rl = checkRateLimit(identifier, rateLimitConfig.max, rateLimitConfig.windowMs);
  if (!rl.allowed) {
    return {
      error: {
        status: 429,
        json: { error: "Rate limit exceeded" },
        headers: {
          "Retry-After": Math.ceil((new Date(rl.info.resetAt).getTime() - Date.now()) / 1000).toString(),
          "X-RateLimit-Limit": rl.info.limit.toString(),
          "X-RateLimit-Remaining": rl.info.remaining.toString(),
          "X-RateLimit-Reset": rl.info.resetAt,
        },
      },
    };
  }

  return {
    user: identifier,
    headers: {
      "X-RateLimit-Limit": rl.info.limit.toString(),
      "X-RateLimit-Remaining": rl.info.remaining.toString(),
      "X-RateLimit-Reset": rl.info.resetAt,
    },
  };
}
exports.enforceAuth = enforceAuth;
