"use strict";
// Ported from src/lib/rateLimit.ts (identical logic).

const rateLimits = new Map();

const DEFAULT_WINDOW_MS = 60 * 1000;
const DEFAULT_MAX_REQUESTS = 120;

function checkRateLimit(identifier, maxRequests = DEFAULT_MAX_REQUESTS, windowMs = DEFAULT_WINDOW_MS) {
  const now = Date.now();

  let record = rateLimits.get(identifier);

  if (!record || now - record.windowStart >= windowMs) {
    record = { count: 1, windowStart: now };
    rateLimits.set(identifier, record);
    return {
      allowed: true,
      info: {
        limit: maxRequests,
        remaining: maxRequests - 1,
        resetAt: new Date(now + windowMs).toISOString(),
      },
    };
  }

  record.count += 1;
  const remaining = Math.max(0, maxRequests - record.count);
  const allowed = record.count <= maxRequests;

  return {
    allowed,
    info: {
      limit: maxRequests,
      remaining,
      resetAt: new Date(record.windowStart + windowMs).toISOString(),
    },
  };
}
exports.checkRateLimit = checkRateLimit;

setInterval(() => {
  const now = Date.now();
  for (const [key, record] of rateLimits.entries()) {
    if (now - record.windowStart >= DEFAULT_WINDOW_MS * 2) {
      rateLimits.delete(key);
    }
  }
}, DEFAULT_WINDOW_MS * 5);
