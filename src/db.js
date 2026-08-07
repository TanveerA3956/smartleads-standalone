"use strict";
// ─── Test data layer ───────────────────────────────────────────────
// In the production app this role is played by:
//   - src/store/index.ts          (domain functions over the stores)
//   - src/lib/persistentStore.ts  (file-persisted store, /tmp on Vercel)
// Those two files are the "database" and were EXCLUDED from this harness
// by design. This module reimplements the exact same store API purely in
// memory so the rest of the backend logic can run unchanged and
// self-contained. Data resets when the process restarts.

const { generateId } = require("./encryption");

class MemoryStore {
  constructor() {
    this.items = [];
  }
  getAll() {
    return [...this.items];
  }
  getById(id) {
    return this.items.find((i) => i && i.id === id);
  }
  add(item) {
    this.items = [item, ...this.items];
  }
  addMany(items) {
    this.items = [...items, ...this.items];
  }
  set(items) {
    this.items = [...items];
  }
  update(id, patch) {
    const i = this.items.findIndex((x) => x && x.id === id);
    if (i === -1) return null;
    this.items[i] = { ...this.items[i], ...patch };
    return { ...this.items[i] };
  }
  updateMany(ids, patch) {
    this.items.forEach((item, i) => {
      if (item && item.id && ids.includes(item.id)) {
        this.items[i] = { ...item, ...patch };
      }
    });
  }
  delete(id) {
    const len = this.items.length;
    this.items = this.items.filter((i) => i && i.id !== id);
    return this.items.length !== len;
  }
  count() {
    return this.items.length;
  }
  filter(pred) {
    return this.items.filter(pred);
  }
  clear() {
    this.items = [];
  }
  trim(max) {
    if (this.items.length > max) this.items = this.items.slice(0, max);
  }
}

const stores = {};
function getStore(name) {
  if (!stores[name]) stores[name] = new MemoryStore();
  return stores[name];
}

// ─── Store singletons (same getters the ported libs expect) ───────
exports.getLeadsStore = () => getStore("leads");
exports.getApprovalsStore = () => getStore("approvals");
exports.getEventsStore = () => getStore("events");
exports.getSocialStore = () => getStore("social");
exports.getAPIKeysStore = () => getStore("api-keys");
exports.getAuditStore = () => getStore("audit");
exports.getUsersStore = () => getStore("users");

// ─── Domain functions (ported from src/store/index.ts) ─────────────

const CUSTOMER_BASE = 24;

exports.generateId = generateId;

function getLeads() {
  return exports.getLeadsStore().getAll();
}
exports.getLeads = getLeads;

exports.setLeads = (leads) => exports.getLeadsStore().set(leads);
exports.addLeads = (leads) => exports.getLeadsStore().addMany(leads);
exports.addLead = (lead) => exports.getLeadsStore().add(lead);
exports.deleteLead = (id) => exports.getLeadsStore().delete(id);

exports.updateLeadContacted = (id, contacted) => exports.getLeadsStore().update(id, { contacted });
exports.updateLeadsContacted = (ids, contacted) => exports.getLeadsStore().updateMany(ids, { contacted });

exports.getCustomerCount = () => {
  const contacted = exports.getLeadsStore().filter((l) => l.contacted === true).length;
  const approved = exports.getApprovalsStore().filter((a) => a.status === "Approved").length;
  return CUSTOMER_BASE + contacted + approved;
};

exports.getApprovals = () => exports.getApprovalsStore().getAll();
exports.addApproval = (approval) => exports.getApprovalsStore().add(approval);

exports.getLiveEvents = () => exports.getEventsStore().getAll();

exports.recordLiveEvent = (event) => {
  const saved = {
    id: generateId("event"),
    timestamp: event.timestamp || new Date().toISOString(),
    type: event.type,
    title: event.title,
    description: event.description,
  };
  exports.getEventsStore().add(saved);
  exports.getEventsStore().trim(40);
  return saved;
};

// Live history (ephemeral chart data, in-memory in production too)
let liveHistory = [];
exports.getLiveHistory = () => [...liveHistory];
exports.recordHistoryPoint = () => {
  const point = {
    timestamp: new Date().toISOString(),
    totalLeads: exports.getLeadsStore().count(),
    customers: exports.getCustomerCount(),
    approvals: exports.getApprovalsStore().count(),
  };
  const prev = liveHistory[liveHistory.length - 1];
  if (
    prev &&
    prev.totalLeads === point.totalLeads &&
    prev.customers === point.customers &&
    prev.approvals === point.approvals
  ) {
    liveHistory[liveHistory.length - 1] = point;
  } else {
    liveHistory = [...liveHistory, point].slice(-24);
  }
  return point;
};

// ─── Social posts (ported from src/store/index.ts seed) ────────────

function seedSocialPosts() {
  const store = exports.getSocialStore();
  if (store.count() > 0) return;

  const posts = [
    {
      id: "post_denim_drop",
      platform: "Instagram",
      brand: "SmartLeads Retail",
      imageUrl: "",
      caption: "New denim arrivals are live. Comment your size and we will send the best fit guide.",
      campaign: "Spring Denim Retargeting",
      postedAt: new Date(Date.now() - 1000 * 60 * 48).toISOString(),
      likes: 842,
      comments: [
        {
          id: "comment_seed_1",
          user: "maya_style",
          text: "Can you send the size chart for the relaxed jacket?",
          timestamp: new Date(Date.now() - 1000 * 60 * 34).toISOString(),
        },
      ],
    },
    {
      id: "post_sneaker_restock",
      platform: "TikTok",
      brand: "SmartLeads Retail",
      imageUrl: "",
      caption: "The limited sneaker restock opens today. Reply RESTOCK if you want the link first.",
      campaign: "Limited Sneaker Restock",
      postedAt: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
      likes: 1360,
      comments: [
        {
          id: "comment_seed_2",
          user: "runclub_omar",
          text: "RESTOCK size 10 please",
          timestamp: new Date(Date.now() - 1000 * 60 * 70).toISOString(),
        },
      ],
    },
    {
      id: "post_weekend_bag",
      platform: "Facebook",
      brand: "SmartLeads Retail",
      imageUrl: "",
      caption: "Weekend travel bags are back. Ask a question below and our team will follow up.",
      campaign: "Weekend Travel Bag Launch",
      postedAt: new Date(Date.now() - 1000 * 60 * 130).toISOString(),
      likes: 516,
      comments: [],
    },
  ];

  posts.forEach((p) => store.add(p));
}

exports.getSocialPosts = () => {
  seedSocialPosts();
  return exports.getSocialStore().getAll().map((post) => ({
    ...post,
    comments: Array.isArray(post.comments) ? [...post.comments] : [],
  }));
};

exports.addSocialComment = (postId, comment) => {
  seedSocialPosts();
  const store = exports.getSocialStore();
  const post = store.getById(postId);
  if (!post) return null;

  const updatedComments = [...(Array.isArray(post.comments) ? post.comments : []), comment];
  const updatedLikes = post.likes + 3 + Math.floor(Math.random() * 8);
  store.update(postId, { comments: updatedComments, likes: updatedLikes });

  return { ...post, comments: updatedComments, likes: updatedLikes };
};

// ─── Audit trail (ported from src/store/index.ts) ──────────────────

exports.recordAudit = (entry) => {
  const auditEntry = {
    id: generateId("audit"),
    timestamp: new Date().toISOString(),
    ...entry,
  };
  exports.getAuditStore().add(auditEntry);
  exports.getAuditStore().trim(500);
};

exports.getAuditLog = () => exports.getAuditStore().getAll();
