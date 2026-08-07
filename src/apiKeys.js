"use strict";
// Ported from src/lib/apiKeys.ts (identical logic, uses the in-memory test store).

const { getAPIKeysStore, recordAudit } = require("./db");
const { generateId, hashAPIKey, generateAPIKeyToken } = require("./encryption");

function createAPIKey(userId, name, scopes) {
  const token = generateAPIKeyToken();
  const hashedKey = hashAPIKey(token);
  const prefix = token.substring(0, 12);

  const key = {
    id: generateId("apikey"),
    name,
    hashedKey,
    prefix,
    userId,
    scopes,
    createdAt: new Date().toISOString(),
    rateLimit: 60,
    active: true,
    requestCount: 0,
  };

  getAPIKeysStore().add(key);
  recordAudit({
    userId,
    action: "key_created",
    resource: `apikey:${key.id}`,
    details: `Created API key "${name}" with scopes: ${scopes.join(", ")}`,
  });

  return { key, token };
}
exports.createAPIKey = createAPIKey;

function validateAPIKey(token, requiredScope) {
  if (!token || !token.startsWith("slk_")) return null;

  const hashedToken = hashAPIKey(token);
  const store = getAPIKeysStore();
  const keys = store.getAll();

  const key = keys.find((k) => k.hashedKey === hashedToken && k.active);
  if (!key) return null;

  if (key.expiresAt && new Date(key.expiresAt) < new Date()) {
    return null;
  }

  if (requiredScope && !key.scopes.includes("admin:full") && !key.scopes.includes(requiredScope)) {
    return null;
  }

  store.update(key.id, {
    lastUsedAt: new Date().toISOString(),
    requestCount: (key.requestCount || 0) + 1,
  });

  return key;
}
exports.validateAPIKey = validateAPIKey;

function revokeAPIKey(id, userId) {
  const store = getAPIKeysStore();
  const key = store.getById(id);

  if (!key || key.userId !== userId) return false;

  store.update(id, { active: false });

  recordAudit({
    userId,
    action: "key_revoked",
    resource: `apikey:${id}`,
    details: `Revoked API key "${key.name}"`,
  });

  return true;
}
exports.revokeAPIKey = revokeAPIKey;

function getUserAPIKeys(userId) {
  const store = getAPIKeysStore();
  const keys = store.getAll();

  return keys
    .filter((k) => k.userId === userId && k.active)
    .map(({ hashedKey, ...rest }) => rest);
}
exports.getUserAPIKeys = getUserAPIKeys;

function updateAPIKey(id, userId, updates) {
  const store = getAPIKeysStore();
  const key = store.getById(id);

  if (!key || key.userId !== userId) return null;

  return store.update(id, updates);
}
exports.updateAPIKey = updateAPIKey;
