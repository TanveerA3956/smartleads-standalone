"use strict";
// Ported from src/app/api/mock-social/route.ts (GET / POST).

const { addSocialComment, getSocialPosts } = require("../src/db");
const { createAndStoreLead } = require("../src/liveSimulation");
const { enforceAuth } = require("../src/authGuard");

function detectSignals(text) {
  const lower = String(text).toLowerCase();
  const signals = ["commented on marketed post"];

  if (lower.includes("restock")) signals.push("restock request");
  if (lower.includes("size") || lower.includes("fit")) signals.push("asked about sizing");
  if (lower.includes("link") || lower.includes("send")) signals.push("clicked link");
  if (lower.includes("buy") || lower.includes("cart")) signals.push("added to cart");

  return signals;
}

exports.list = async (ctx) => {
  const auth = enforceAuth(ctx, "social:read");
  if (auth.error) return auth.error;
  return { status: 200, json: { posts: getSocialPosts() }, headers: auth.headers };
};

exports.post = async (ctx) => {
  try {
    const auth = enforceAuth(ctx, "social:write");
    if (auth.error) return auth.error;

    const { postId, user, email, text } = ctx.body || {};

    if (!postId || !user || !text) {
      return { status: 400, json: { error: "postId, user, and text are required" } };
    }

    const post = getSocialPosts().find((p) => p.id === postId);
    if (!post) {
      return { status: 404, json: { error: "Post not found" } };
    }

    const signals = detectSignals(text);
    const urgency = signals.some((s) => s.includes("restock") || s.includes("cart")) ? "high" : "medium";
    const lead = await createAndStoreLead(
      {
        name: user,
        email: email || `${String(user).toLowerCase().replace(/[^a-z0-9]+/g, ".")}@social.example`,
        phone: "",
        platform: post.platform,
        signals,
        urgency,
        date: new Date().toISOString(),
        behavioralSentence: `${signals.join("; ")}; ${post.campaign}; ${
          urgency === "high" ? "HIGH urgency" : "Medium urgency"
        }`,
      },
      `${user} replied to the ${post.campaign} social post and was added as a lead.`
    );

    const comment = {
      id: "comment_" + Math.random().toString(36).substring(2, 10) + "_" + Date.now().toString(36),
      user,
      text,
      timestamp: new Date().toISOString(),
      convertedLeadId: lead.id,
    };
    const updatedPost = addSocialComment(postId, comment);

    return { status: 200, json: { success: true, post: updatedPost, lead } };
  } catch (error) {
    return { status: 500, json: { error: error.message } };
  }
};
