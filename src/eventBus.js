"use strict";
// Adapted from src/lib/eventBus.ts.
// Production streams to ReadableStream controllers; here we stream to
// plain Node HTTP `res` objects. The event schema, replay and emitters
// are identical.

const { generateId } = require("./encryption");

const clients = new Map(); // id -> res
let recentEvents = [];

function sendFrame(res, event) {
  if (res.writableEnded) return false;
  try {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
    return true;
  } catch {
    return false;
  }
}

function addSSEClient(res) {
  const id = generateId("sse");
  clients.set(id, res);

  const replay = recentEvents.slice(0, 10);
  for (const event of replay) {
    sendFrame(res, event);
  }

  res.on("close", () => removeSSEClient(id));
  return id;
}
exports.addSSEClient = addSSEClient;

function removeSSEClient(id) {
  clients.delete(id);
}
exports.removeSSEClient = removeSSEClient;

function broadcastEvent(type, payload, urgency = "normal") {
  const event = {
    id: generateId("evt"),
    type,
    payload,
    timestamp: new Date().toISOString(),
    urgency,
  };

  recentEvents = [event, ...recentEvents].slice(0, 50);

  const dead = [];
  for (const [id, res] of clients.entries()) {
    if (!sendFrame(res, event)) dead.push(id);
  }
  dead.forEach((id) => clients.delete(id));

  return event;
}
exports.broadcastEvent = broadcastEvent;

exports.getRecentEvents = () => [...recentEvents];
exports.getConnectedClientCount = () => clients.size;

// ─── Convenience emitters ─────────────────────────────────────────

exports.emitLeadCreated = (leadName, platform, leadId) =>
  broadcastEvent("lead.created", { leadName, platform, leadId }, "normal");

exports.emitLeadScored = (leadName, score, priority, leadId) =>
  broadcastEvent("lead.scored", { leadName, score, priority, leadId }, "normal");

exports.emitUrgentAlert = (leadName, trigger, recommendedAction, leadId, minutesAgo = 0) =>
  broadcastEvent("lead.urgent_alert", { leadName, trigger, recommendedAction, leadId, minutesAgo }, "critical");

exports.emitSocialConversion = (user, platform, leadId) =>
  broadcastEvent("social.comment_converted", { user, platform, leadId }, "high");

exports.emitApprovalChanged = (name, status, approvalId) =>
  broadcastEvent("approval.status_changed", { name, status, approvalId }, "normal");
