/**
 * The strict six-field Command contract and its per-intent token rules.
 */

import { COMMAND_FIELDS, INTENTS } from "../types.js";
import { hasDevanagari, hasLatin } from "../speech/numerals.js";

const TOKEN_RULES = {
  add_credit: { required: ["amount", "balance"], optional: ["customer"] },
  record_payment: { required: ["amount", "balance"], optional: ["customer"] },
  check_balance: { required: ["balance"], optional: ["customer"] },
  daily_summary: { required: ["udhaar", "jama", "net"], optional: [] },
  send_reminder: { required: [], optional: ["balance", "customer"] },
  clarify: { required: [], optional: ["customer"] },
  error: { required: [], optional: [] },
};

export function tokensIn(template) {
  return [...String(template).matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
}

/**
 * @param {unknown} command
 * @returns {{ok: boolean, errors: string[]}}
 */
export function validateCommand(command) {
  const errors = [];

  if (!command || typeof command !== "object" || Array.isArray(command)) {
    return { ok: false, errors: ["command is not an object"] };
  }

  const keys = Object.keys(command);
  for (const field of COMMAND_FIELDS) {
    if (!keys.includes(field)) errors.push(`missing field: ${field}`);
  }
  for (const key of keys) {
    if (!COMMAND_FIELDS.includes(key)) errors.push(`unexpected field: ${key}`);
  }

  if (!INTENTS.includes(command.intent)) {
    errors.push(`unknown intent: ${command.intent}`);
  }

  if (typeof command.customer_name !== "string") {
    errors.push("customer_name must be a string");
  }

  if (!Array.isArray(command.items) || command.items.some((i) => typeof i !== "string")) {
    errors.push("items must be an array of strings");
  }

  if (command.amount !== null && !Number.isFinite(command.amount)) {
    errors.push("amount must be a finite number or null");
  }

  if (typeof command.spoken_reply !== "string" || !hasDevanagari(command.spoken_reply)) {
    errors.push("spoken_reply must contain Devanagari");
  }

  if (typeof command.display_reply !== "string" || !hasLatin(command.display_reply)) {
    errors.push("display_reply must contain Latin script");
  }

  const rule = TOKEN_RULES[command.intent];
  if (rule && typeof command.spoken_reply === "string") {
    const present = tokensIn(command.spoken_reply);
    for (const token of rule.required) {
      if (!present.includes(token)) {
        errors.push(`spoken_reply missing required token: {${token}}`);
      }
    }
    const allowed = new Set([...rule.required, ...rule.optional]);
    for (const token of present) {
      if (!allowed.has(token)) {
        errors.push(`spoken_reply has token not allowed for ${command.intent}: {${token}}`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export function assertCommand(command) {
  const { ok, errors } = validateCommand(command);
  if (!ok) throw new Error(`Invalid Command: ${errors.join("; ")}`);
  return command;
}
