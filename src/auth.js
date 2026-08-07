"use strict";
// Ported from src/lib/auth.ts (identical logic, uses the in-memory test store).

const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { getUsersStore } = require("./db");
const { getJwtSecret } = require("./encryption");

async function registerUser(name, email, password) {
  const store = getUsersStore();
  const normalizedEmail = String(email).trim().toLowerCase();

  const existing = store.getById(normalizedEmail) || store.getAll().find((u) => String(u.email).toLowerCase() === normalizedEmail);
  if (existing) {
    throw new Error("User with this email already exists");
  }

  const hashedPassword = await bcrypt.hash(password, 12);
  const id = `user_${Date.now()}_${crypto.randomBytes(8).toString("hex")}`;
  const createdAt = new Date().toISOString();

  store.add({ id, name, email: normalizedEmail, password: hashedPassword, createdAt });

  const token = jwt.sign({ id, email: normalizedEmail, name }, getJwtSecret(), { expiresIn: "7d" });

  return { user: { id, name, email: normalizedEmail, createdAt }, token };
}
exports.registerUser = registerUser;

async function loginUser(email, password) {
  const store = getUsersStore();
  const normalizedEmail = String(email).trim().toLowerCase();

  const user = store.getAll().find((u) => String(u.email).toLowerCase() === normalizedEmail);
  if (!user) {
    throw new Error("Invalid email or password");
  }

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    throw new Error("Invalid email or password");
  }

  const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, getJwtSecret(), { expiresIn: "7d" });

  return { user: { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt }, token };
}
exports.loginUser = loginUser;

function verifyToken(token) {
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    return { id: decoded.id, email: decoded.email, name: decoded.name };
  } catch {
    return null;
  }
}
exports.verifyToken = verifyToken;
