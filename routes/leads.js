"use strict";
// Ported from src/app/api/leads/route.ts (GET / DELETE / PATCH).

const { getLeads, deleteLead, updateLeadContacted } = require("../src/db");
const { advanceLiveSimulation } = require("../src/liveSimulation");
const { enforceAuth } = require("../src/authGuard");

exports.list = async (ctx) => {
  const auth = enforceAuth(ctx, "leads:read");
  if (auth.error) return auth.error;

  try {
    await advanceLiveSimulation();
    let filtered = getLeads();
    const q = ctx.query;

    if (q.name) {
      filtered = filtered.filter((l) => l.name.toLowerCase().includes(q.name.toLowerCase()));
    }
    if (q.platform) {
      filtered = filtered.filter((l) => l.platform.toLowerCase() === q.platform.toLowerCase());
    }
    if (q.priority) {
      filtered = filtered.filter((l) => String(l.priority).toLowerCase() === q.priority.toLowerCase());
    }
    if (q.contacted !== undefined && q.contacted !== null) {
      const isContacted = q.contacted === "true";
      filtered = filtered.filter((l) => l.contacted === isContacted);
    }

    return { status: 200, json: filtered, headers: auth.headers };
  } catch (error) {
    return { status: 500, json: { error: error.message } };
  }
};

exports.remove = async (ctx) => {
  try {
    const auth = enforceAuth(ctx, "leads:delete");
    if (auth.error) return auth.error;

    const id = ctx.query.id;
    if (!id) {
      return { status: 400, json: { error: "Lead ID is required" } };
    }

    const deleted = deleteLead(id);
    if (!deleted) {
      return { status: 404, json: { error: "Lead not found" } };
    }

    return { status: 200, json: { success: true, message: `Lead ${id} deleted successfully` } };
  } catch (error) {
    return { status: 500, json: { error: error.message } };
  }
};

exports.patch = async (ctx) => {
  try {
    const auth = enforceAuth(ctx, "leads:write");
    if (auth.error) return auth.error;

    const { id, contacted } = ctx.body || {};
    if (!id || contacted === undefined) {
      return { status: 400, json: { error: "Lead ID and contacted status are required" } };
    }

    const updated = updateLeadContacted(id, contacted);
    if (!updated) {
      return { status: 404, json: { error: "Lead not found" } };
    }

    return { status: 200, json: updated };
  } catch (error) {
    return { status: 500, json: { error: error.message } };
  }
};
