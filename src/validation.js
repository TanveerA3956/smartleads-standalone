"use strict";
// Ported from src/lib/validation.ts (identical logic).

function validateString(value, min = 0, max = Infinity) {
  if (typeof value !== "string") return false;
  const len = value.trim().length;
  return len >= min && len <= max;
}

function validateEmail(value) {
  if (!validateString(value, 5, 255)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validateArray(value, itemValidator) {
  if (!Array.isArray(value)) return false;
  return value.every(itemValidator);
}

function validateAPIKeyPayload(data) {
  const errors = [];

  if (!data) return { success: false, errors: ["Request body is missing"] };

  if (!validateString(data.name, 1, 100)) {
    errors.push("Name must be a string between 1 and 100 characters");
  }

  if (!validateArray(data.scopes, (s) => validateString(s, 1, 50))) {
    errors.push("Scopes must be an array of valid strings");
  }

  if (errors.length > 0) return { success: false, errors };

  return { success: true, data: { name: data.name.trim(), scopes: data.scopes } };
}

function validateLeadUpdatePayload(data) {
  const errors = [];

  if (!data) return { success: false, errors: ["Request body is missing"] };

  const validFields = ["name", "email", "phone", "platform", "contacted"];
  const updates = {};

  for (const field of validFields) {
    if (data[field] !== undefined) {
      if (field === "email" && !validateEmail(data[field])) {
        errors.push("Invalid email format");
      } else if (field === "contacted" && typeof data[field] !== "boolean") {
        errors.push("Contacted must be a boolean");
      } else {
        updates[field] = data[field];
      }
    }
  }

  if (errors.length > 0) return { success: false, errors };
  if (Object.keys(updates).length === 0) return { success: false, errors: ["No valid fields to update"] };

  return { success: true, data: updates };
}

module.exports = {
  validateString,
  validateEmail,
  validateArray,
  validateAPIKeyPayload,
  validateLeadUpdatePayload,
};
