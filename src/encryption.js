"use strict";
// Ported from src/lib/encryption.ts (identical logic).

const crypto = require("crypto");

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;
const SALT = "smartleads-pii-salt-v1";

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET environment variable is not set");
  }
  return secret;
}
exports.getJwtSecret = getJwtSecret;

function getEncryptionKey() {
  return crypto.pbkdf2Sync(getJwtSecret(), SALT, 100000, 32, "sha256");
}

function encryptPII(plaintext) {
  if (!plaintext) return "";
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(plaintext, "utf8", "hex");
  encrypted += cipher.final("hex");
  const authTag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted}`;
}
exports.encryptPII = encryptPII;

function decryptPII(encrypted) {
  if (!encrypted || !encrypted.includes(":")) return encrypted;
  try {
    const key = getEncryptionKey();
    const parts = encrypted.split(":");
    if (parts.length !== 3) return encrypted;
    const iv = Buffer.from(parts[0], "hex");
    const authTag = Buffer.from(parts[1], "hex");
    const ciphertext = parts[2];
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    let decrypted = decipher.update(ciphertext, "hex", "utf8");
    decrypted += decipher.final("utf8");
    return decrypted;
  } catch {
    return encrypted;
  }
}
exports.decryptPII = decryptPII;

function hashForSearch(data) {
  if (!data) return "";
  const key = getEncryptionKey();
  return crypto.createHmac("sha256", key).update(data.toLowerCase().trim()).digest("hex").substring(0, 16);
}
exports.hashForSearch = hashForSearch;

function hashAPIKey(key) {
  return crypto.createHash("sha256").update(key).digest("hex");
}
exports.hashAPIKey = hashAPIKey;

function generateAPIKeyToken() {
  const randomBytes = crypto.randomBytes(32);
  return `slk_${randomBytes.toString("base64url")}`;
}
exports.generateAPIKeyToken = generateAPIKeyToken;

function generateId(prefix = "id") {
  const random = crypto.randomBytes(6).toString("hex");
  const ts = Date.now().toString(36);
  return `${prefix}_${random}_${ts}`;
}
exports.generateId = generateId;
