"use strict";
// Ported from src/app/api/upload/route.ts (POST, multipart/form-data).
// Same caps (5 MB, 10,000 rows), auto-mapping, LLM-assisted mapping and
// scoring as production.

const { parseFile, autoMapColumns, getLLMAssistedMapping, normalizeRows } = require("../src/normalizer");
const { scoreBatchLeads } = require("../src/scoring");
const { addLeads, generateId } = require("../src/db");
const { enforceAuth } = require("../src/authGuard");

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 10000;

exports.post = async (ctx) => {
  try {
    const auth = enforceAuth(ctx, "leads:write");
    if (auth.error) return auth.error;

    const file = ctx.files && ctx.files.file;
    const mappingRaw = ctx.body && ctx.body.mapping;
    const force = ctx.body && ctx.body.force;

    if (!file) {
      return { status: 400, json: { error: "No file uploaded" } };
    }

    if (file.size > MAX_FILE_BYTES) {
      return {
        status: 413,
        json: { error: `File is too large. Maximum allowed size is ${MAX_FILE_BYTES / (1024 * 1024)} MB.` },
      };
    }

    const rawRows = await parseFile(file.buffer, file.name);

    if (rawRows.length === 0) {
      return { status: 400, json: { error: "The uploaded file is empty" } };
    }

    if (rawRows.length > MAX_ROWS) {
      return {
        status: 413,
        json: { error: `File contains too many rows (${rawRows.length}). Maximum allowed is ${MAX_ROWS}.` },
      };
    }

    const headers = Object.keys(rawRows[0]);
    let activeMapping = null;

    if (mappingRaw) {
      try {
        activeMapping = typeof mappingRaw === "string" ? JSON.parse(mappingRaw) : mappingRaw;
      } catch {
        return { status: 400, json: { error: "Invalid column mapping format" } };
      }
    }

    if (!activeMapping) {
      const autoMap = autoMapColumns(headers);
      if (autoMap) {
        activeMapping = autoMap;
      } else {
        const suggestedMapping = await getLLMAssistedMapping(headers);

        if (force !== "true") {
          return { status: 200, json: { mappingRequired: true, headers, suggestedMapping } };
        }
        activeMapping = suggestedMapping;
      }
    }

    const normalized = normalizeRows(rawRows, activeMapping);
    const scored = await scoreBatchLeads(normalized);

    const processedLeads = scored.map((lead) => ({ ...lead, id: generateId() }));
    addLeads(processedLeads);

    return { status: 200, json: { success: true, mappingUsed: activeMapping, leads: processedLeads } };
  } catch (error) {
    return { status: 500, json: { error: error.message } };
  }
};
