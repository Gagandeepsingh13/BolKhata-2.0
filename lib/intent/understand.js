/**
 * Decide what one utterance means by cross-checking two readers:
 *
 *   rules — the local grammar (always available, no key, deterministic)
 *   ai    — an optional model's {intent, customer_name, amount, items}
 *
 * The aim is not "always save" but "never silently save a guess, and never
 * leave the shopkeeper stuck":
 *
 *   both agree                  -> save (large credits are still gated)
 *   only the AI understood      -> hold for Confirm
 *   they disagree               -> ask which is right
 *   something is missing        -> ask for just that
 *   neither found anything      -> plain "say it again"
 *
 * Customers are matched from the words actually heard; the AI's spelling of a
 * name is only used when those words support it.
 *
 * Pure functions: no DOM, no storage, no network.
 */

import { tokenize, parseAmount, detectDirection, phoneticKey, NOT_NAME } from "./normalize.js";
import { matchCustomers, pickCustomer, guessName, candidatesFrom, MAX_AMOUNT } from "./resolve.js";
import { makeCommand } from "./replies.js";
import { cleanWords, cleanItems } from "../providers/prompts.js";
import { isLookup } from "./answers.js";

export const MUTATING = new Set(["add_credit", "record_payment"]);
const READS = new Set(["check_balance", "send_reminder", "daily_summary"]);

/** Refusals that stand whatever the AI says. */
const HARD_GUARDS = new Set(["two_customers", "total_mismatch", "invalid_amount"]);

const intentFor = (direction) => (direction === "credit" ? "add_credit" : direction === "payment" ? "record_payment" : null);
export const directionFor = (intent) => (intent === "add_credit" ? "credit" : intent === "record_payment" ? "payment" : null);

function validAmount(value) {
  const n = Math.round(Number(value));
  return value != null && Number.isFinite(n) && n > 0 && n <= MAX_AMOUNT ? n : null;
}

/** The AI's name, but only if the heard words support it. */
function supportedName(aiName, tokens) {
  const words = cleanWords(aiName).split(" ").filter(Boolean);
  if (!words.length || words.some((w) => NOT_NAME.has(w.toLowerCase()))) return "";
  const heard = new Map(tokens.map((tok) => [phoneticKey(tok), tok]));
  const found = words.map((w) => heard.get(phoneticKey(w)));
  return found.every(Boolean) ? words.join(" ") : "";
}

/** Who the sentence is about: heard words first, AI name second. */
function findPerson(tokens, roster, ai) {
  const heard = matchCustomers(tokens, roster).matches;
  if (heard.length) {
    const picked = pickCustomer(heard);
    return picked.customer
      ? { customer: picked.customer, ambiguous: [], newName: "", fromAiOnly: false }
      : { customer: null, ambiguous: picked.ambiguous, newName: "", fromAiOnly: false };
  }
  const aiName = cleanWords(ai?.customer_name);
  if (aiName) {
    const viaAi = matchCustomers(tokenize(aiName), roster).matches;
    if (viaAi.length) {
      const picked = pickCustomer(viaAi);
      return picked.customer
        ? { customer: picked.customer, ambiguous: [], newName: "", fromAiOnly: true }
        : { customer: null, ambiguous: picked.ambiguous, newName: "", fromAiOnly: true };
    }
  }
  const guess = ai && !aiName ? "" : guessName(tokens);
  // A long "name" is leftover chatter, not a person: ask instead.
  const newName = supportedName(aiName, tokens) || (guess.split(" ").length <= 2 ? guess : "");
  return { customer: null, ambiguous: [], newName, fromAiOnly: false };
}

function readResult(transcript, intent, person) {
  if (intent === "daily_summary") {
    return { transcript, command: makeCommand(intent), candidates: [], customerId: null, hint: null };
  }
  if (person.customer) {
    return {
      transcript,
      command: makeCommand(intent, { customer_name: person.customer.name }),
      candidates: [],
      customerId: person.customer.id,
      hint: null,
    };
  }
  if (person.ambiguous.length) {
    return {
      transcript,
      command: makeCommand("clarify", { customer_name: person.ambiguous[0].customer.name }),
      candidates: candidatesFrom(person.ambiguous),
      customerId: null,
      hint: "ambiguous_customer",
      action: intent,
    };
  }
  return {
    transcript,
    command: makeCommand("error", { customer_name: person.newName }),
    candidates: [],
    customerId: null,
    hint: "unknown_customer",
  };
}

function mutationResult(transcript, intent, person, amount, items) {
  const data = { amount, items };
  if (person.customer) {
    return {
      transcript,
      command: makeCommand(intent, { ...data, customer_name: person.customer.name }),
      candidates: [],
      customerId: person.customer.id,
      hint: null,
    };
  }
  const ambiguous = person.ambiguous.length > 0;
  const name = ambiguous ? person.ambiguous[0].customer.name : person.newName;
  return {
    transcript,
    command: makeCommand("clarify", { ...data, customer_name: name }),
    candidates: ambiguous ? candidatesFrom(person.ambiguous) : [],
    customerId: null,
    hint: ambiguous ? "ambiguous_customer" : "new_customer",
    action: intent,
  };
}

/** A partly understood entry that the app will ask about. */
function makeDraft(transcript, person, { amount = null, amountOptions = [], direction = null, items = [] }) {
  return {
    transcript,
    customerId: person.customer?.id ?? null,
    customerName: person.customer?.name ?? "",
    newName: person.customer ? "" : person.newName,
    candidateIds: person.ambiguous.map((m) => m.customer.id),
    amount,
    amountOptions: [...new Set(amountOptions.filter(Boolean))],
    direction,
    items,
  };
}

export function draftComplete(draft) {
  return Boolean(draft && (draft.customerId || draft.newName) && draft.amount && draft.direction);
}

/**
 * @param {object} input
 * @param {string} input.transcript
 * @param {Array} input.roster
 * @param {import("../types.js").TurnResult} input.rules  resolveTurn() output
 * @param {object|null} [input.ai]  the model's parsed JSON, or null
 * @returns {{kind:"result", result:object, confirm:boolean, source:string}
 *          |{kind:"ask", draft:object, source:string}}
 */
export function understand({ transcript, roster = [], rules, ai = null }) {
  const done = (result, source, confirm = false) => ({ kind: "result", result, confirm, source });
  const ask = (draft, source) => ({ kind: "ask", draft, source });

  if (HARD_GUARDS.has(rules.hint)) return done(rules, "rules");

  const tokens = tokenize(transcript);
  if (!tokens.length) return done(rules, "rules");

  const useAi = ai && typeof ai === "object" ? ai : null;
  const person = findPerson(tokens, roster, useAi);

  const rulesIntent = rules.command.intent === "clarify" ? rules.action : rules.command.intent;
  const rulesMutates = MUTATING.has(rulesIntent);
  const heardAmount = validAmount(parseAmount(tokens).amount);
  const rulesAmount = rulesMutates ? validAmount(rules.command.amount) : heardAmount;
  const refusedByWords = rules.hint === "negated";

  const askOr = (fields, source) => {
    const draft = makeDraft(transcript, person, fields);
    // Nothing concrete to ask about: say so plainly instead.
    if (!draft.customerId && !draft.candidateIds.length && !draft.amount && !draft.amountOptions.length) {
      const keep = ["negated", "unknown_customer", "vague_amount"].includes(rules.hint);
      return done(keep ? rules : { ...rules, command: makeCommand("error"), candidates: [], hint: "out_of_domain" }, source);
    }
    return ask(draft, source);
  };

  /* ---------- rules only (no key, offline, or the AI failed) ---------- */
  if (!useAi) {
    if (rules.command.intent !== "error") return done(rules, "rules");
    if (refusedByWords || rules.hint === "unknown_customer") return done(rules, "rules");
    const { direction } = detectDirection(tokens);
    return askOr({ amount: heardAmount, direction }, "rules");
  }

  /* ---------- both readers ---------- */
  const aiIntent = MUTATING.has(useAi.intent) || READS.has(useAi.intent) ? useAi.intent : null;
  const aiAmount = validAmount(useAi.amount);
  const items = cleanItems(useAi.items);

  if (!aiIntent) {
    if (READS.has(rulesIntent)) return done(rules, "rules");
    if (refusedByWords) return done(rules, "both");
    // The rules would save but the AI is not sure: ask, do not save.
    return askOr({ amount: rulesAmount ?? aiAmount, direction: null, items }, "disagree");
  }

  if (READS.has(aiIntent)) {
    if (rulesIntent === aiIntent && rules.command.intent !== "error") return done(rules, "both");
    return done(readResult(transcript, aiIntent, person), "ai"); // reading changes nothing
  }

  const amountsClash = aiAmount && rulesAmount && aiAmount !== rulesAmount;
  const directionClash = rulesMutates && rulesIntent !== aiIntent;
  const amount = amountsClash ? null : (aiAmount ?? rulesAmount);
  const direction = directionClash ? null : directionFor(aiIntent);
  const hasPerson = person.customer || person.ambiguous.length || person.newName;

  if (!amount || !direction || !hasPerson) {
    return askOr(
      { amount, direction, items, amountOptions: amountsClash ? [aiAmount, rulesAmount] : [] },
      amountsClash || directionClash ? "disagree" : "ai"
    );
  }

  const rulesSameItems = rules.command.items?.length ? rules.command.items : items;
  const result = mutationResult(transcript, aiIntent, person, amount, rulesMutates ? rulesSameItems : items);

  const agreed =
    rulesMutates &&
    rules.command.intent !== "error" &&
    rulesIntent === aiIntent &&
    rulesAmount === amount &&
    !person.fromAiOnly &&
    (rules.customerId ?? null) === (result.customerId ?? null);

  return done(result, agreed ? "both" : "ai", !agreed);
}

const SHORT_ANSWER_TOKENS = 6;

/**
 * Apply a spoken answer to an open draft. Returns the updated draft, or null
 * when the words are not an answer (then they are treated as a new turn).
 */
export function answerDraft(draft, transcript, roster = []) {
  if (!draft) return null;
  const tokens = tokenize(transcript);
  if (!tokens.length || tokens.length > SHORT_ANSWER_TOKENS) return null;
  // "Ramesh ka kitna baaki" names a customer but must not move the entry to them.
  if (isLookup(transcript, roster)) return null;

  const amount = validAmount(parseAmount(tokens).amount);
  const { direction } = detectDirection(tokens.filter((t) => !["ko", "ne", "को", "ने"].includes(t)));
  const matches = matchCustomers(tokens, roster).matches;
  const picked = pickCustomer(matches).customer;

  // A sentence naming someone *and* an amount is a fresh entry, not an answer.
  if (matches.length && amount) return null;

  const next = { ...draft };
  let changed = false;
  if (direction) {
    next.direction = direction;
    changed = true;
  }
  if (amount) {
    next.amount = amount;
    changed = true;
  }
  if (picked && !draft.customerId) {
    next.customerId = picked.id;
    next.customerName = picked.name;
    next.newName = "";
    next.candidateIds = [];
    changed = true;
  } else if (!matches.length && !direction && !amount && !draft.customerId && !draft.newName) {
    // A bare new name answers "who?".
    const name = guessName(tokens);
    if (name && tokens.length <= 3) {
      next.newName = name;
      changed = true;
    }
  }
  if (!changed) return null;
  next.transcript = `${draft.transcript} · ${transcript}`;
  return next;
}

export { intentFor };
