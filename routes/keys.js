"use strict";
// Ported from:
//   - src/app/api/keys/route.ts (GET / POST)
//   - src/app/api/keys/[id]/route.ts (DELETE / PATCH)

const { verifyToken } = require("../src/auth");
const { createAPIKey, getUserAPIKeys, revokeAPIKey, updateAPIKey } = require("../src/apiKeys");

function getUserId(ctx) {
  const token = ctx.cookies.token;
  if (!token) return null;
  const decoded = verifyToken(token);
  return decoded ? decoded.id : null;
}

exports.list = async (ctx) => {
  const userId = getUserId(ctx);
  if (!userId) return { status: 401, json: { error: "Unauthorized" } };

  try {
    const keys = getUserAPIKeys(userId);
    return { status: 200, json: { data: keys } };
  } catch {
    return { status: 500, json: { error: "Failed to fetch API keys" } };
  }
};

exports.create = async (ctx) => {
  const userId = getUserId(ctx);
  if (!userId) return { status: 401, json: { error: "Unauthorized" } };

  try {
    const { name, scopes } = ctx.body || {};

    if (!name || typeof name !== "string" || name.length < 1) {
      return { status: 400, json: { error: "Invalid key name" } };
    }
    if (!Array.isArray(scopes) || scopes.length === 0) {
      return { status: 400, json: { error: "At least one scope is required" } };
    }

    const { key, token } = createAPIKey(userId, name, scopes);

    return {
      status: 201,
      json: { message: "API key created successfully", data: { key, token } },
    };
  } catch {
    return { status: 500, json: { error: "Failed to create API key" } };
  }
};

exports.remove = async (ctx, res, params) => {
  const userId = getUserId(ctx);
  if (!userId) return { status: 401, json: { error: "Unauthorized" } };

  try {
    const success = revokeAPIKey(params.id, userId);
    if (!success) {
      return { status: 404, json: { error: "Key not found or unauthorized" } };
    }
    return { status: 200, json: { message: "API key revoked successfully" } };
  } catch {
    return { status: 500, json: { error: "Failed to revoke API key" } };
  }
};

exports.patch = async (ctx, res, params) => {
  const userId = getUserId(ctx);
  if (!userId) return { status: 401, json: { error: "Unauthorized" } };

  try {
    const body = ctx.body || {};
    const updates = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.scopes !== undefined) updates.scopes = body.scopes;
    if (body.rateLimit !== undefined) updates.rateLimit = body.rateLimit;

    if (Object.keys(updates).length === 0) {
      return { status: 400, json: { error: "No valid fields to update" } };
    }

    const updatedKey = updateAPIKey(params.id, userId, updates);
    if (!updatedKey) {
      return { status: 404, json: { error: "Key not found or unauthorized" } };
    }

    return { status: 200, json: { message: "API key updated successfully", data: updatedKey } };
  } catch {
    return { status: 500, json: { error: "Failed to update API key" } };
  }
};
