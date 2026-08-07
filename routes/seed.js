"use strict";
// Ported from src/app/api/seed/route.ts (POST).

const { ensureDemoData } = require("../src/seedData");
const { enforceAuth } = require("../src/authGuard");

exports.post = async (ctx) => {
  const auth = enforceAuth(ctx, "admin:full");
  if (auth.error) return auth.error;

  try {
    await ensureDemoData();
    return { status: 200, json: { success: true } };
  } catch {
    return { status: 500, json: { error: "Failed to seed data" } };
  }
};
