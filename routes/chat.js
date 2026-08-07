"use strict";
// Ported from src/app/api/chat/route.ts (POST).

const { processChatQuery } = require("../src/chatbot");
const { getLeads, updateLeadsContacted } = require("../src/db");
const { enforceAuth } = require("../src/authGuard");

const FILTER_FIELDS = new Set(["score", "priority", "urgency", "platform", "name", "date", "contacted"]);
const FILTER_OPERATORS = new Set(["gt", "lt", "eq", "contains"]);
const MAX_UPDATE_IDS = 100;

exports.post = async (ctx) => {
  try {
    const auth = enforceAuth(ctx, "chat:query");
    if (auth.error) return auth.error;

    const { query, leads, history } = ctx.body || {};

    if (!query) {
      return { status: 400, json: { error: "Missing required parameter: query" } };
    }

    let activeLeads = Array.isArray(leads) ? leads : getLeads();
    const result = await processChatQuery(query, activeLeads, history || []);

    if (result.actions) {
      const allLeads = getLeads();
      const validIds = new Set(allLeads.map((l) => l.id));

      for (const action of result.actions) {
        if (action.type === "UPDATE_STATUS") {
          const payload = action.payload || {};
          const contacted = payload.contacted === true;
          const ids = payload.ids;

          if (Array.isArray(ids) && ids.length > 0) {
            const idsToUpdate = ids
              .filter((id) => typeof id === "string" && validIds.has(id))
              .slice(0, MAX_UPDATE_IDS);
            if (idsToUpdate.length > 0) {
              updateLeadsContacted(idsToUpdate, contacted);
            }
          }
        }
        if (action.type === "FILTER" && action.payload) {
          const { field, operator, value } = action.payload;
          if (
            typeof field === "string" &&
            FILTER_FIELDS.has(field) &&
            typeof operator === "string" &&
            FILTER_OPERATORS.has(operator) &&
            value !== undefined
          ) {
            activeLeads = activeLeads.filter((l) => {
              const fieldVal = l[field];
              if (fieldVal === undefined) return false;
              if (operator === "gt") return Number(fieldVal) > Number(value);
              if (operator === "lt") return Number(fieldVal) < Number(value);
              if (operator === "eq") return String(fieldVal).toLowerCase() === String(value).toLowerCase();
              if (operator === "contains") return String(fieldVal).toLowerCase().includes(String(value).toLowerCase());
              return true;
            });
            const count = activeLeads.length;
            result.message += ` Found ${count} matching lead${count !== 1 ? "s" : ""}.`;
          }
        }
        if (action.type === "RESET_FILTERS") {
          activeLeads = getLeads();
          result.message += " Showing all leads.";
        }
      }
    }

    return { status: 200, json: { ...result, filteredLeads: activeLeads }, headers: auth.headers };
  } catch (error) {
    return { status: 500, json: { error: error.message } };
  }
};
