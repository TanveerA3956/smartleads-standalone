"use strict";
// Ported from:
//   - src/app/api/auth/login/route.ts
//   - src/app/api/auth/register/route.ts
//   - src/app/api/auth/me/route.ts
//   - src/app/api/auth/logout/route.ts

const { loginUser, registerUser, verifyToken } = require("../src/auth");
const { checkRateLimit } = require("../src/rateLimit");
const { getClientIp } = require("../src/authGuard");

const LOGIN_MAX_PER_MIN = 10;
const REGISTER_MAX_PER_MIN = 5;

const TOKEN_COOKIE = (value) => ({
  name: "token",
  value,
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  maxAge: value ? 7 * 24 * 60 * 60 : 0,
  path: "/",
});

exports.login = async (ctx) => {
  const ip = getClientIp(ctx);
  const rl = checkRateLimit(`login:${ip}`, LOGIN_MAX_PER_MIN, 60000);
  if (!rl.allowed) {
    return { status: 429, json: { error: "Too many login attempts. Please try again later." }, headers: { "Retry-After": "60" } };
  }

  try {
    const { email, password } = ctx.body || {};
    if (!email || !password) {
      return { status: 400, json: { error: "Email and password are required" } };
    }

    const result = await loginUser(email, password);
    return { status: 200, json: { user: result.user, token: result.token }, cookies: [TOKEN_COOKIE(result.token)] };
  } catch (error) {
    return { status: 401, json: { error: error.message } };
  }
};

exports.register = async (ctx) => {
  const ip = getClientIp(ctx);
  const rl = checkRateLimit(`register:${ip}`, REGISTER_MAX_PER_MIN, 60000);
  if (!rl.allowed) {
    return { status: 429, json: { error: "Too many registration attempts from this IP. Please try again later." }, headers: { "Retry-After": "60" } };
  }

  try {
    const { name, email, password } = ctx.body || {};

    if (!name || !email || !password) {
      return { status: 400, json: { error: "Name, email, and password are required" } };
    }
    if (password.length < 6) {
      return { status: 400, json: { error: "Password must be at least 6 characters" } };
    }

    const result = await registerUser(name, email, password);
    return { status: 200, json: { user: result.user, token: result.token }, cookies: [TOKEN_COOKIE(result.token)] };
  } catch (error) {
    return { status: 400, json: { error: error.message } };
  }
};

exports.me = async (ctx) => {
  const token = ctx.cookies.token;
  if (!token) {
    return { status: 401, json: { error: "Not authenticated" } };
  }

  const user = verifyToken(token);
  if (!user) {
    return { status: 401, json: { error: "Invalid token" } };
  }

  return { status: 200, json: { user } };
};

exports.logout = async () => {
  return { status: 200, json: { success: true }, cookies: [TOKEN_COOKIE("")] };
};
