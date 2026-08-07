"use strict";
// Ported from src/app/api/approvals/route.ts (GET / POST).

const { getApprovals } = require("../src/db");
const { submitApprovalRequest } = require("../src/liveSimulation");
const { enforceAuth } = require("../src/authGuard");

exports.list = async (ctx) => {
  const auth = enforceAuth(ctx, "analytics:read");
  if (auth.error) return auth.error;
  return { status: 200, json: { approvals: getApprovals() }, headers: auth.headers };
};

exports.create = async (ctx) => {
  try {
    const auth = enforceAuth(ctx, "leads:write");
    if (auth.error) return auth.error;

    const body = ctx.body || {};
    const required = ["name", "email", "platform", "source", "campaign"];
    for (const field of required) {
      if (!body[field]) {
        return { status: 400, json: { error: `${field} is required` } };
      }
    }

    if (!body.consentPersonalInfo || !body.consentSocialAnalytics) {
      return { status: 400, json: { error: "Both consent checkboxes are required" } };
    }

    const approval = await submitApprovalRequest({
      name: body.name,
      email: body.email,
      platform: body.platform,
      source: body.source,
      campaign: body.campaign,
      consentPersonalInfo: !!body.consentPersonalInfo,
      consentSocialAnalytics: !!body.consentSocialAnalytics,
    });

    return { status: 200, json: { success: true, approval } };
  } catch (error) {
    return { status: 500, json: { error: error.message } };
  }
};
