/**
 * Cue tables that decide which intent a sentence is asking for.
 * Order matters: reminder, summary, balance, then the mutating verbs.
 */

import { hasWord, findNumbers } from "./normalize.js";

const REMINDER = ["reminder", "remind", "रिमाइंडर", "yaad", "याद"];
const REMINDER_TAIL = ["dila", "dilado", "bhej", "bhejo", "bhejdo", "दिला", "भेज", "भेजो"];

const SUMMARY = ["hisaab", "hisab", "summary", "हिसाब", "सारांश"];
const TODAY = ["aaj", "आज", "today", "todays"];

const BALANCE = ["baaki", "baki", "hisaab", "hisab", "bakaya", "bakaaya", "बाकी", "हिसाब", "बकाया", "balance", "बैलेंस", "owe", "owes", "due"];
const OWED = ["udhaar", "udhar", "udhaari", "paise", "paisa", "उधार", "उधारी", "पैसे", "पैसा"];
const QUESTION = ["kitna", "kitne", "kitni", "कितना", "कितने", "कितनी", "how", "what"];

const CREDIT_VERBS = [
  "udhaar", "udhar", "udhaari", "chadhao", "chadha", "likh", "likho",
  "likhdo", "jod", "उधार", "उधर", "चढ़ाओ", "लिख", "लिखो", "जोड़",
  "badha", "चढ़ा", "बढ़ा", "credit", "credited", "borrowed", "took", "tab",
];
const PAYMENT_VERBS = [
  "jama", "jamaa", "wapas", "wapis", "liye", "liya", "mila", "जमा",
  "वापस", "लिया", "लिए", "मिला", "mile", "mil", "मिले", "मिल",
  "ghata", "ghatao", "घटा", "घटाओ", "kaat", "kaato", "काट", "काटो",
  "chuka", "chukaye", "चुका", "चुकाए", "paid", "kam", "कम",
  "pays", "received", "repaid", "returned", "cleared",
];
const NEUTRAL_VERBS = [
  "diye", "diya", "de", "dena", "do", "di", "दिए", "दिया", "दे", "देना", "दो", "दी",
];
const POSTPOSITIONS = ["ko", "ne", "ka", "ki", "ke", "को", "ने", "का", "की", "के"];

export function hasPostposition(tokens) {
  return tokens.some((tok) => POSTPOSITIONS.includes(tok));
}

/**
 * @param {string[]} tokens
 * @returns {{intent: string, reason: string|null}}
 */
export function detectIntent(tokens) {
  if (!tokens.length) return { intent: "error", reason: "empty" };

  if (hasWord(tokens, REMINDER)) {
    const isBareYaad = hasWord(tokens, ["yaad", "याद"]) && !hasWord(tokens, REMINDER_TAIL);
    if (!isBareYaad) return { intent: "send_reminder", reason: null };
  }

  const hasToday = hasWord(tokens, TODAY);
  const hasSummaryWord = hasWord(tokens, SUMMARY);

  if (
    (hasSummaryWord && (hasToday || hasWord(tokens, ["summary", "सारांश"]))) ||
    (hasToday &&
      hasWord(tokens, ["total", "report", "टोटल", "रिपोर्ट", "समरी"]) &&
      !tokens.some((tok) => /^\d/.test(tok)))
  ) {
    return { intent: "daily_summary", reason: null };
  }
  if (
    hasToday &&
    hasWord(tokens, QUESTION) &&
    hasWord(tokens, ["udhaar", "jama", "balance", "उधार", "जमा", "बैलेंस"])
  ) {
    return { intent: "daily_summary", reason: null };
  }

  // "Ramesh ka kitna udhaar hai" asks for the balance.
  if (hasWord(tokens, QUESTION) && hasWord(tokens, OWED) && !tokens.some((tok) => /^\d/.test(tok))) {
    return { intent: "check_balance", reason: null };
  }

  if (hasSummaryWord || hasWord(tokens, BALANCE)) {
    // With an amount and no question word it is an entry ("120 baaki mein").
    const hasAmount = tokens.some((tok) => /^\d/.test(tok)) || findNumbers(tokens).some((n) => !n.quantity);
    if (hasWord(tokens, QUESTION) || (hasPostposition(tokens) && !hasAmount)) {
      return { intent: "check_balance", reason: null };
    }
  }

  if (
    hasWord(tokens, CREDIT_VERBS) ||
    hasWord(tokens, PAYMENT_VERBS) ||
    hasWord(tokens, NEUTRAL_VERBS) ||
    hasPostposition(tokens) ||
    tokens.some((tok) => /^\d/.test(tok))
  ) {
    return { intent: "mutating", reason: null };
  }

  return { intent: "error", reason: "out_of_domain" };
}
