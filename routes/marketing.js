"use strict";
// Ported from src/app/api/marketing/route.ts (POST).

const { generateMarketingStrategy } = require("../src/marketing");
const { getLeads } = require("../src/db");
const { enforceAuth } = require("../src/authGuard");

exports.post = async (ctx) => {
  try {
    const auth = enforceAuth(ctx, "marketing:generate");
    if (auth.error) return auth.error;

    const { leads, assignTasks } = ctx.body || {};
    const activeLeads = Array.isArray(leads) ? leads : getLeads();
    const result = await generateMarketingStrategy(activeLeads, assignTasks !== false);

    return { status: 200, json: result };
  } catch (error) {
    return { status: 500, json: { error: error.message } };
  }
};
