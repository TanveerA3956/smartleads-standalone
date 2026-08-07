"use strict";
// Ported from src/app/api/live-feed/route.ts (GET).

const { getLiveSnapshot } = require("../src/liveSimulation");
const { enforceAuth } = require("../src/authGuard");

exports.get = async (ctx) => {
  const auth = enforceAuth(ctx, "analytics:read");
  if (auth.error) return auth.error;

  try {
    const snapshot = await getLiveSnapshot();
    return { status: 200, json: snapshot, headers: auth.headers };
  } catch (error) {
    return { status: 500, json: { error: error.message } };
  }
};
