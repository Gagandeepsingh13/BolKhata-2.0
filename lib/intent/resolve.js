/**
 * Local, deterministic Hinglish resolver.
 *
 * resolveTurn(transcript, roster) -> TurnResult
 *
 * It never throws: an unexpected failure becomes an `error` command.
 * The supported grammar is documented in README.md.
 */

import {
  tokenize,
  parseAmount,
  extractItems,
  detectDirection,
  findNumbers,
  isNegated,
  isStopword,
  phoneticKey,
  QUANTITY_UNITS,
  CURRENCY_WORDS,
  NOT_NAME,
} from "./normalize.js";
import { detectIntent } from "./grammar.js";
import { makeCommand } from "./replies.js";

export const MAX_AMOUNT = 1000000;

const EN_MARKERS = new Set(["to", "from", "for", "on"]);

const POSTPOSITIONS = new Set(["ko", "ne", "ka", "ki", "ke", "को", "ने", "का", "की", "के"]);
const DIRECTION_WORDS = new Set([
  "udhaar", "udhar", "udhaari", "jama", "jamaa", "diye", "diya", "de", "dena",
  "do", "di", "liye", "liya", "le", "lena", "li", "wapas", "wapis", "mila",
  "bhej", "bhejo", "bhejdo", "kar", "karo", "kardo", "likh", "likho", "likhdo",
  "chadhao", "chadha", "jod", "reminder", "yaad", "dila", "dilado", "kitna",
  "kitne", "kitni", "baaki", "baki", "hisaab", "hisab", "summary", "total",
  "aaj", "kal", "abhi", "hai", "hain", "tha", "the", "thi", "bata", "batao",
  "batado", "suno", "उधार", "उधर", "जमा", "दिए", "दिया", "दे", "देना", "दो",
  "दी", "लिए", "लिया", "ले", "लेना", "ली", "वापस", "मिला", "भेज", "भेजो",
  "कर", "करो", "लिख", "लिखो", "रिमाइंडर", "याद", "दिला", "कितना", "कितने",
  "कितनी", "बाकी", "हिसाब", "आज", "कल", "अभी", "है", "हैं", "था", "थे",
  "थी", "बताओ", "सुनो", "कुल", "mile", "mil", "मिले", "मिल", "kiya", "kiye",
  "किया", "किए", "किये", "gaya", "गया", "गए", "aaya", "आया", "आए", "bakaya",
  "बकाया", "naam", "नाम", "khate", "खाते",
]);

function containsInOrder(haystack, needle) {
  if (!needle.length) return false;
  let j = 0;
  for (const tok of haystack) {
    if (tok === needle[j]) {
      j += 1;
      if (j === needle.length) return true;
    }
  }
  return false;
}

function containsContiguous(haystack, needle) {
  if (!needle.length) return false;
  for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    let ok = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

/**
 * Match the spoken phrase against names and name+note.
 * @returns {{matches: Array, score: number, spokenTokens: Set<string>}}
 */
export function matchCustomers(tokens, roster = []) {
  const matches = [];
  const transcriptKeys = tokens.map(phoneticKey);

  for (const customer of roster) {
    if (!customer || !customer.name) continue;
    const nameTokens = tokenize(customer.name);
    const noteTokens = tokenize(customer.note || "");
    if (!nameTokens.length) continue;

    const nameKeys = nameTokens.map(phoneticKey);
    const noteKeys = noteTokens.map(phoneticKey);

    const nameInOrder = containsInOrder(transcriptKeys, nameKeys);
    if (!nameInOrder) continue;

    const nameContiguous = containsContiguous(transcriptKeys, nameKeys);
    const notePresent = noteKeys.length > 0 && containsInOrder(transcriptKeys, noteKeys);
    const combinedContiguous =
      noteKeys.length > 0 && containsContiguous(transcriptKeys, [...nameKeys, ...noteKeys]);

    let score = 1;
    if (nameContiguous) score = 2;
    if (notePresent) score = 3;
    if (combinedContiguous) score = 4;

    matches.push({
      customer,
      score,
      usedNote: notePresent || combinedContiguous,
      nameKeys,
      noteKeys,
    });
  }

  matches.sort((a, b) => b.score - a.score);

  const spokenTokens = new Set();
  const spokenKeys = new Set();
  for (const m of matches) {
    for (const tok of tokenize(m.customer.name)) {
      spokenTokens.add(tok);
      spokenKeys.add(phoneticKey(tok));
    }
    for (const tok of tokenize(m.customer.note || "")) {
      spokenTokens.add(tok);
      spokenKeys.add(phoneticKey(tok));
    }
  }

  return { matches, score: matches[0]?.score ?? 0, spokenTokens, spokenKeys };
}

/**
 * Decide which matched customer a sentence means. Identity is the customer
 * id, never the display name: two people can both be called "Ramesh".
 *
 * - exactly one match                       -> that customer
 * - exactly one name+note match, no collision -> that customer
 * - a name+note match that collides with a customer whose *name* contains
 *   the note words ("Ramesh" note "mistri" vs a customer named
 *   "Ramesh Mistri")                         -> ambiguous
 * - no note match, one strictly longer full-name match ("Ramesh Kumar" vs
 *   "Ramesh" when the sentence says "Ramesh Kumar") -> that customer
 * - otherwise                                 -> ambiguous
 *
 * @returns {{customer: object|null, ambiguous: Array}}
 */
export function pickCustomer(matches) {
  if (!matches.length) return { customer: null, ambiguous: [] };
  if (matches.length === 1) return { customer: matches[0].customer, ambiguous: [] };

  const noteMatches = matches.filter((m) => m.usedNote);
  if (noteMatches.length === 1) {
    const winner = noteMatches[0];
    const collisions = matches.filter(
      (m) =>
        m !== winner &&
        winner.noteKeys.length > 0 &&
        winner.noteKeys.every((key) => m.nameKeys.includes(key))
    );
    if (!collisions.length) return { customer: winner.customer, ambiguous: [] };
    return { customer: null, ambiguous: [winner, ...collisions] };
  }
  if (noteMatches.length > 1) return { customer: null, ambiguous: noteMatches };

  const contiguous = matches.filter((m) => m.score >= 2);
  const longest = Math.max(...contiguous.map((m) => m.nameKeys.length), 0);
  const top = contiguous.filter((m) => m.nameKeys.length === longest);
  if (longest > 1 && top.length === 1) return { customer: top[0].customer, ambiguous: [] };

  return { customer: null, ambiguous: matches };
}

/**
 * How many *different* people a sentence mentions. A match whose name is a
 * prefix-subset of another match's name ("Ramesh" inside "Ramesh Kumar") is
 * the same mention; two customers who share a name are one mention.
 */
function mentionCount(matches) {
  const groups = [];
  for (const m of matches) {
    const key = m.nameKeys.join(" ");
    if (groups.some((g) => g === key)) continue;
    groups.push(key);
  }
  return groups.filter(
    (g) => !groups.some((other) => other !== g && other.split(" ").length > g.split(" ").length && other.startsWith(g + " "))
  ).length;
}

function titleCase(text) {
  return String(text)
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** Could this word be (part of) a person's name? */
function couldBeName(tok) {
  return (
    tok.length >= 2 &&
    !NOT_NAME.has(tok) &&
    !isStopword(tok) &&
    !DIRECTION_WORDS.has(tok) &&
    !CURRENCY_WORDS.has(tok) &&
    !QUANTITY_UNITS.has(tok) &&
    !/^\d/.test(tok) &&
    !findNumbers([tok]).length
  );
}

/**
 * Guess a new customer's name: the words right before a person marker
 * ("गोपाल को", "Ramesh mistri ne"), otherwise name-like words before the
 * amount. Returns "" when nothing looks like a person, so the app asks.
 */
export function guessName(tokens) {
  for (let i = 1; i < tokens.length; i += 1) {
    if (!POSTPOSITIONS.has(tokens[i])) continue;
    let start = i;
    while (start > 0 && couldBeName(tokens[start - 1])) start -= 1;
    if (start < i) return titleCase(tokens.slice(Math.max(start, i - 3), i).join(" "));
  }

  // English puts the name after the marker: "add 300 to Gopal".
  for (let i = 0; i < tokens.length - 1; i += 1) {
    if (!EN_MARKERS.has(tokens[i])) continue;
    let end = i + 1;
    while (end < tokens.length && end - i <= 2 && couldBeName(tokens[end])) end += 1;
    if (end > i + 1) return titleCase(tokens.slice(i + 1, end).join(" "));
  }

  const firstNumber = tokens.findIndex((tok) => /^\d/.test(tok) || findNumbers([tok]).length);
  const head = tokens.slice(0, firstNumber >= 0 ? firstNumber : tokens.length);
  const start = head.findIndex(couldBeName);
  if (start < 0) return "";
  let end = start;
  while (end < head.length && end - start < 2 && couldBeName(head[end])) end += 1;
  return titleCase(head.slice(start, end).join(" "));
}

export function candidatesFrom(matches) {
  return matches.map(({ customer }) => ({
    id: customer.id,
    name: customer.name,
    note: customer.note || "",
    balance: Number(customer.balance) || 0,
    lastActivityAt: customer.lastActivityAt ?? null,
  }));
}

function errorResult(transcript, hint, customerName = "") {
  return {
    transcript,
    command: makeCommand("error", { customer_name: customerName }),
    candidates: [],
    customerId: null,
    hint,
  };
}

function resolveInner(transcript, roster) {
  const tokens = tokenize(transcript);
  if (!tokens.length) return errorResult(transcript, "empty");

  const { intent, reason } = detectIntent(tokens);
  if (intent === "error") return errorResult(transcript, reason || "out_of_domain");

  const { matches, spokenTokens, spokenKeys } = matchCustomers(tokens, roster);
  const numbers = findNumbers(tokens);
  const guessed = guessName(tokens);

  if (intent === "daily_summary") {
    return {
      transcript,
      command: makeCommand("daily_summary", { customer_name: "", items: [], amount: null }),
      candidates: [],
      customerId: null,
      hint: null,
    };
  }

  const picked = pickCustomer(matches);

  if (intent === "check_balance" || intent === "send_reminder") {
    if (!matches.length) return errorResult(transcript, "unknown_customer", guessed);
    if (!picked.customer) {
      return {
        transcript,
        command: makeCommand("clarify", { customer_name: guessed, amount: null }),
        candidates: candidatesFrom(picked.ambiguous),
        customerId: null,
        hint: "ambiguous_customer",
        action: intent,
      };
    }
    return {
      transcript,
      command: makeCommand(intent, {
        customer_name: picked.customer.name,
        items: [],
        amount: null,
      }),
      candidates: [],
      customerId: picked.customer.id,
      hint: null,
    };
  }

  // Two different people in one sentence is an error, never a sum.
  if (mentionCount(matches) >= 2) {
    return errorResult(transcript, "two_customers", guessed);
  }

  // Mutating intent: credit or payment.
  const { amount: rawAmount, error: amountError } = parseAmount(tokens);
  if (amountError) return errorResult(transcript, amountError, guessed);
  if (rawAmount == null) return errorResult(transcript, "missing_amount", guessed);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > MAX_AMOUNT) {
    return errorResult(transcript, "invalid_amount", guessed);
  }
  // "mat likhna", "udhaar nahi", "agar aaye to": not an instruction to save.
  if (isNegated(tokens)) return errorResult(transcript, "negated", guessed);

  // Whole rupees only: paise are rounded to the nearest rupee.
  const amount = Math.round(rawAmount);
  if (amount <= 0) return errorResult(transcript, "invalid_amount", guessed);

  const { direction, reason: dirReason } = detectDirection(tokens);
  if (!direction) return errorResult(transcript, dirReason || "no_direction", guessed);

  if (!matches.length && !guessed) {
    return errorResult(transcript, "missing_name", "");
  }

  const extraStop = new Set([...spokenTokens, ...tokenize(guessed)]);
  const extraStopKeys = new Set([...spokenKeys, ...tokenize(guessed).map(phoneticKey)]);
  const items = extractItems(tokens, { numbers, extraStop, extraStopKeys });
  const commandIntent = direction === "credit" ? "add_credit" : "record_payment";

  if (!matches.length) {
    return {
      transcript,
      command: makeCommand("clarify", { customer_name: guessed, items, amount }),
      candidates: [],
      customerId: null,
      hint: "new_customer",
      action: commandIntent,
    };
  }

  if (!picked.customer) {
    return {
      transcript,
      command: makeCommand("clarify", { customer_name: guessed, items, amount }),
      candidates: candidatesFrom(picked.ambiguous),
      customerId: null,
      hint: "ambiguous_customer",
      action: commandIntent,
    };
  }

  return {
    transcript,
    command: makeCommand(commandIntent, {
      customer_name: picked.customer.name,
      items,
      amount,
    }),
    candidates: [],
    customerId: picked.customer.id,
    hint: null,
  };
}

/**
 * @param {string} transcript
 * @param {Array} roster
 * @returns {import("../types.js").TurnResult}
 */
export function resolveTurn(transcript, roster = []) {
  try {
    return resolveInner(String(transcript ?? ""), Array.isArray(roster) ? roster : []);
  } catch (err) {
    console.error("resolveTurn failed", err);
    return {
      transcript: String(transcript ?? ""),
      command: makeCommand("error"),
      candidates: [],
      customerId: null,
      hint: "resolver_error",
    };
  }
}

export const HINTS = {
  empty: {
    en: "Hold the button, speak when you see “Speak now”, then let go.",
    hinglish: "Button dabaye rakhiye, “Ab boliye…” dikhne par boliye, phir chhodiye.",
    hi: "बटन दबाए रखिए, “अब बोलिए…” दिखने पर बोलिए, फिर छोड़िए।",
  },
  negated: {
    en: "That did not sound like an entry (a refusal, condition or question), so nothing was saved.",
    hinglish: "Ye entry ka order nahi laga (mana, shart ya sawaal) — kuch save nahi kiya.",
    hi: "यह एंट्री का आदेश नहीं लगा (मना, शर्त या सवाल) — कुछ सेव नहीं किया।",
  },
  vague_amount: {
    en: "The amount was not clear. Say one amount.",
    hinglish: "Amount saaf nahi hai. Ek hi rakam boliye.",
    hi: "रकम साफ़ नहीं है। एक ही रकम बोलिए।",
  },
  missing_name: {
    en: "Whose account? Say the name: “Ramesh 500 udhaar”.",
    hinglish: "Kiske khate mein? Naam ke saath bolo: “Ramesh ko 500 udhaar”.",
    hi: "किसके खाते में? नाम के साथ बोलिए: “रमेश को 500 उधार”।",
  },
  missing_amount: {
    en: "No amount heard. Say: “Sunil paid 500”.",
    hinglish: "Amount missing. Bolo: “Ramesh ko 500 udhaar”.",
    hi: "रकम नहीं मिली। बोलिए: “रमेश को 500 उधार”।",
  },
  unknown_customer: {
    en: "Customer not found. Add an entry with their name first.",
    hinglish: "Ye customer nahi mila. Pehle naam bolkar entry karo.",
    hi: "यह ग्राहक नहीं मिला। पहले नाम बोलकर एंट्री करें।",
  },
  no_direction: {
    en: "Credit or payment? Say “Sunil paid 500” or “500 credit to Sunil”.",
    hinglish: "Udhaar ya jama? “Ramesh ko 500” ya “Ramesh ne 500” bolo.",
    hi: "उधार या जमा? “रमेश को 500” या “रमेश ने 500” बोलिए।",
  },
  two_directions: {
    en: "Say credit and payment separately, one at a time.",
    hinglish: "Ek baat mein udhaar aur jama dono nahi. Alag-alag bolo.",
    hi: "एक बात में उधार और जमा दोनों नहीं। अलग-अलग बोलिए।",
  },
  two_customers: {
    en: "One customer at a time, please.",
    hinglish: "Ek baar mein ek hi customer. Do baar bolo.",
    hi: "एक बार में एक ही ग्राहक। दो बार बोलिए।",
  },
  invalid_amount: {
    en: "The amount must be between 1 and 10,00,000.",
    hinglish: "Amount 1 se 10,00,000 ke beech hona chahiye.",
    hi: "रकम 1 से 10,00,000 के बीच होनी चाहिए।",
  },
  total_mismatch: {
    en: "The total does not match the items. Please say it again.",
    hinglish: "Total aur items ka jod match nahi kar raha. Dobara bolo.",
    hi: "टोटल और चीज़ों का जोड़ मेल नहीं खा रहा। दोबारा बोलिए।",
  },
  out_of_domain: {
    en: "That did not sound like a khata entry. Try: “Sunil paid 500”.",
    hinglish: "Ye hisaab ki baat nahi lagi. Jaise: “Ramesh ko 500 udhaar”.",
    hi: "यह हिसाब की बात नहीं लगी। जैसे: “रमेश को 500 उधार”।",
  },
  ambiguous_customer: {
    en: "More than one customer matches. Pick one below.",
    hinglish: "Ek se zyada customer match hue. Neeche se chuniye.",
    hi: "एक से ज़्यादा ग्राहक मिले। नीचे से चुनिए।",
  },
  new_customer: {
    en: "This looks like a new customer. Save?",
    hinglish: "Ye naya customer lagta hai. Naam jodkar entry save karein?",
    hi: "यह नया ग्राहक लगता है। नाम जोड़कर एंट्री सेव करें?",
  },
  resolver_error: {
    en: "Something went wrong. Please say it again.",
    hinglish: "Kuch galat ho gaya. Phir se boliye.",
    hi: "कुछ गलत हो गया। फिर से बोलिए।",
  },
};
