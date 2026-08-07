"use strict";
// Ported from src/lib/normalizer.ts (identical logic).
// Uses the same optional OpenRouter call for LLM column mapping, with the
// same 120s timeout and the same deterministic fallbacks.

const ExcelJS = require("exceljs");
const csvParser = require("csv-parser");
const { Readable } = require("stream");
const axios = require("axios");

async function parseFile(buffer, originalName) {
  const ext = String(originalName).split(".").pop().toLowerCase();

  if (ext === "json") {
    try {
      const parsed = JSON.parse(buffer.toString("utf8"));
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      throw new Error("Invalid JSON file format");
    }
  } else if (ext === "xlsx") {
    try {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      const worksheet = workbook.worksheets[0];
      if (!worksheet) throw new Error("Empty worksheet");

      const headerValues = worksheet.getRow(1).values;
      const headers = headerValues.slice(1).map((h) => String(h ?? "").trim());
      if (headers.length === 0) throw new Error("Empty worksheet");

      const rows = [];
      worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (rowNumber === 1) return;
        const values = row.values;
        const obj = {};
        headers.forEach((header, i) => {
          if (!header) return;
          let value = values[i + 1];
          if (value && typeof value === "object") {
            value = value.text ?? value.result ?? "";
          }
          obj[header] = value;
        });
        rows.push(obj);
      });
      return rows;
    } catch {
      throw new Error("Invalid Excel file format");
    }
  } else if (ext === "xls") {
    throw new Error("Legacy .xls files are not supported. Please convert to .xlsx or CSV.");
  } else if (ext === "csv" || String(originalName).endsWith(".csv")) {
    return new Promise((resolve, reject) => {
      const results = [];
      const stream = Readable.from(buffer.toString("utf8"));
      stream
        .pipe(csvParser())
        .on("data", (data) => results.push(data))
        .on("end", () => resolve(results))
        .on("error", (err) => reject(new Error(`Invalid CSV file: ${err.message}`)));
    });
  } else {
    throw new Error("Unsupported file format. Please upload CSV, JSON, or Excel.");
  }
}
exports.parseFile = parseFile;

function autoMapColumns(headers) {
  const lowercaseHeaders = headers.map((h) => String(h).toLowerCase().trim());
  const mapping = {};

  const findMatch = (synonyms) => {
    for (const syn of synonyms) {
      const idx = lowercaseHeaders.findIndex((h) => h.includes(syn) || syn.includes(h));
      if (idx !== -1) return headers[idx];
    }
    return "";
  };

  mapping.name = findMatch(["name", "customer", "buyer", "fullname", "first", "client"]);
  mapping.email = findMatch(["email", "mail", "contact", "address"]);
  mapping.phone = findMatch(["phone", "tel", "mobile", "number", "cell"]);
  mapping.platform = findMatch(["platform", "social", "source", "channel", "media", "network"]);
  mapping.signals = findMatch(["signal", "action", "behavior", "activity", "engagement", "event", "history", "comment", "message"]);
  mapping.urgency = findMatch(["urgency", "intent", "priority", "speed", "marker"]);
  mapping.date = findMatch(["date", "time", "created", "timestamp"]);

  if (!mapping.name || !mapping.email || !mapping.signals) return null;

  return mapping;
}
exports.autoMapColumns = autoMapColumns;

const positionalFallback = (headers) => ({
  name: headers[0] || "",
  email: headers[1] || "",
  phone: "",
  platform: "",
  signals: headers[2] || "",
  urgency: "",
  date: "",
});

async function getLLMAssistedMapping(headers) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const model = process.env.OPENROUTER_MODEL || "openai/gpt-oss-20b:free";

  if (!apiKey) {
    return (
      autoMapColumns(headers) || {
        name: headers.find((h) => /name/i.test(h)) || headers[0] || "",
        email: headers.find((h) => /email|mail/i.test(h)) || headers[1] || "",
        phone: headers.find((h) => /phone/i.test(h)) || "",
        platform: headers.find((h) => /platform|social/i.test(h)) || "",
        signals: headers.find((h) => /signal|action|activity|comment|message/i.test(h)) || headers[2] || "",
        urgency: headers.find((h) => /urgency|intent/i.test(h)) || "",
        date: headers.find((h) => /date|time/i.test(h)) || "",
      }
    );
  }

  try {
    const prompt = `You are a data normalization assistant. Map the following list of columns from a retail marketing dataset to our standard fields.
Standard fields:
- name (customer name)
- email (customer email address)
- phone (customer phone number or phone contact)
- platform (social media source, e.g. Facebook, Instagram, TikTok, LinkedIn, Twitter/X)
- signals (behavioral interaction descriptions, e.g., added to cart, restock request, size inquiry, fit question, wishlist save)
- urgency (any column indicating urgency level, buying intent, or urgency markers)
- date (date/timestamp of interaction)

Input Columns:
${headers.map((h) => `- "${h}"`).join("\n")}

Respond ONLY with a JSON object mapping standard fields to the exact input columns. If a standard field has no matching input column, map it to an empty string "". Do not include markdown code block formatting or any explanation. Example output:
{"name":"Customer Name","email":"Email Address","phone":"","platform":"Social Channel","signals":"Activity Log","urgency":"","date":"Created At"}`;

    const response = await axios.post(
      "https://openrouter.ai/api/v1/chat/completions",
      { model, messages: [{ role: "user", content: prompt }], temperature: 0.1 },
      {
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        timeout: 120000,
        signal: AbortSignal.timeout(120000),
      }
    );

    let content = response.data?.choices?.[0]?.message?.content?.trim() || "";
    if (content.startsWith("```")) {
      content = content.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
    }

    const mapping = JSON.parse(content);

    return {
      name: mapping.name || "",
      email: mapping.email || "",
      phone: mapping.phone || "",
      platform: mapping.platform || "",
      signals: mapping.signals || "",
      urgency: mapping.urgency || "",
      date: mapping.date || "",
    };
  } catch {
    return autoMapColumns(headers) || positionalFallback(headers);
  }
}
exports.getLLMAssistedMapping = getLLMAssistedMapping;

function normalizeRows(rows, mapping) {
  return rows.map((row, idx) => {
    const name = String(row[mapping.name] || `Lead #${idx + 1}`).trim();
    const email = String(row[mapping.email] || "").trim();
    const phone = String(row[mapping.phone] || "").trim();
    const platform = String(row[mapping.platform] || "unknown").trim();

    const rawSignals = row[mapping.signals];
    let signals = [];
    if (rawSignals) {
      if (Array.isArray(rawSignals)) {
        signals = rawSignals.map((s) => String(s).trim());
      } else if (typeof rawSignals === "string") {
        signals = rawSignals.split(/[;|,]/).map((s) => s.trim()).filter((s) => s.length > 0);
      } else {
        signals = [String(rawSignals).trim()];
      }
    }

    const urgencyVal = String(row[mapping.urgency] || "").trim().toLowerCase();
    let urgency = "medium";
    if (urgencyVal.includes("high") || urgencyVal.includes("urg") || urgencyVal.includes("immediate") || urgencyVal.includes("now")) {
      urgency = "high";
    } else if (urgencyVal.includes("low") || urgencyVal.includes("cold") || urgencyVal.includes("later")) {
      urgency = "low";
    }

    const date = String(row[mapping.date] || new Date().toISOString().split("T")[0]).trim();

    const formattedSignals = signals.join("; ");
    const urgencyMarker = urgency === "high" ? "HIGH urgency" : urgency === "low" ? "Low urgency" : "Medium urgency";
    const behavioralSentence = `${formattedSignals ? formattedSignals + "; " : ""}${urgencyMarker}`;

    return {
      name,
      email,
      phone,
      platform,
      signals,
      urgency,
      date,
      behavioralSentence,
      contacted: false,
    };
  });
}
exports.normalizeRows = normalizeRows;
