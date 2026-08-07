"use strict";
// Ported from src/app/api/events/route.ts (SSE stream).
// Unlike the JSON handlers, this handler writes directly to `res`.

const { addSSEClient } = require("../src/eventBus");
const { enforceAuth } = require("../src/authGuard");

exports.get = async (ctx, res) => {
  const auth = enforceAuth(ctx, "analytics:read");
  if (auth.error) {
    res.writeHead(auth.error.status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(auth.error.json));
    return null;
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const clientId = addSSEClient(res);

  const welcome = {
    id: "welcome",
    type: "system.info",
    payload: { message: "Connected to SmartLeads real-time event stream" },
    timestamp: new Date().toISOString(),
    urgency: "normal",
  };
  res.write(`data: ${JSON.stringify(welcome)}\n\n`);

  const heartbeat = setInterval(() => {
    if (res.writableEnded) {
      clearInterval(heartbeat);
      return;
    }
    try {
      res.write(": heartbeat\n\n");
    } catch {
      clearInterval(heartbeat);
    }
  }, 30000);

  res.on("close", () => clearInterval(heartbeat));

  return null; // server.js must not send a response for SSE routes
};
