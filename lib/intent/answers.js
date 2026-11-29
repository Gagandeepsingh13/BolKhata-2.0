/**
 * Two small readers that run before the ledger grammar:
 *  - yesNo: a spoken "haan" / "नहीं" answering an open card
 *  - reportRequest: "is mahine ka hisaab", "रिपोर्ट भेजो", "कुल कितना बाकी है"
 * Pure functions.
 */

import { tokenize, parseAmount, hasWord } from "./normalize.js";
import { matchCustomers, guessName, resolveTurn } from "./resolve.js";

const YES = [
  "haan", "han", "haa", "ha", "yes", "yeah", "ok", "okay", "theek", "thik", "sahi", "pakka", "save", "confirm",
  "हाँ", "हां", "हा", "ठीक", "सही", "पक्का", "सेव", "ओके", "यस",
];
const NO = [
  "nahi", "nahin", "no", "na", "mat", "cancel", "chhodo", "rahne",
  "नहीं", "नही", "ना", "मत", "रद्द", "कैंसल", "कैंसिल", "छोड़ो", "रहने", "नो",
];
const ANSWER_FILLER = [
  "ji", "jee", "kar", "karo", "kardo", "karein", "do", "dein", "de", "it", "please", "bhai", "hai", "yeh", "ye",
  "जी", "कर", "करो", "करें", "दो", "दें", "दे", "भाई", "है", "ये", "यह",
];

/** @returns {"yes"|"no"|null} only for a short answer made of answer words. */
export function yesNo(text) {
  const tokens = tokenize(text);
  if (!tokens.length || tokens.length > 4) return null;
  const known = (tok) => YES.includes(tok) || NO.includes(tok) || ANSWER_FILLER.includes(tok);
  if (!tokens.every(known)) return null;
  if (hasWord(tokens, NO)) return "no";
  return hasWord(tokens, YES) ? "yes" : null;
}

const WEEK = ["week", "weekly", "hafta", "hafte", "हफ्ता", "हफ्ते", "हफ़्ता", "हफ़्ते", "सप्ताह", "वीक"];
const MONTH = ["month", "monthly", "mahina", "mahine", "महीना", "महीने", "महिना", "महिने", "मंथ"];
const TODAY = ["aaj", "today", "todays", "आज"];
const SEND = [
  "bhej", "bhejo", "bhejdo", "bhejna", "send", "share", "whatsapp", "telegram",
  "भेज", "भेजो", "भेजना", "व्हाट्सएप", "व्हाट्सऐप", "वाट्सएप", "टेलीग्राम", "शेयर",
];
const REPORT = ["report", "summary", "hisaab", "hisab", "रिपोर्ट", "समरी", "हिसाब"];
const EVERYONE = ["kul", "total", "sab", "sabka", "poora", "pura", "all", "कुल", "टोटल", "सब", "सबका", "पूरा"];
const OWED = ["baaki", "baki", "balance", "udhaar", "udhar", "dues", "pending", "बाकी", "बैलेंस", "उधार", "बकाया"];

/**
 * A request about the whole shop's books, never about one customer and never
 * an entry (no amount).
 * @returns {{period:"today"|"week"|"month"|"all", share:boolean, dues:boolean}|null}
 */
export function reportRequest(text, roster = []) {
  const tokens = tokenize(text);
  if (!tokens.length) return null;
  if (parseAmount(tokens).amount != null) return null;
  if (matchCustomers(tokens, roster).matches.length || guessName(tokens)) return null;

  const period = hasWord(tokens, MONTH) ? "month" : hasWord(tokens, WEEK) ? "week" : null;
  const reports = hasWord(tokens, REPORT);
  const owed = hasWord(tokens, OWED);
  const send = hasWord(tokens, SEND);

  if (send && (reports || owed || period)) {
    const dues = !period && !hasWord(tokens, TODAY) && owed;
    return { period: period || (dues ? "all" : "today"), share: true, dues };
  }
  if (period && (reports || owed || hasWord(tokens, EVERYONE))) return { period, share: false, dues: false };
  if (!hasWord(tokens, TODAY) && hasWord(tokens, EVERYONE) && owed) return { period: "all", share: false, dues: true };
  return null;
}

const LOOKUPS = ["check_balance", "daily_summary", "send_reminder"];

/** A question about the books, or a reminder. It never answers an open card. */
export function isLookup(text, roster = []) {
  return Boolean(reportRequest(text, roster)) || LOOKUPS.includes(resolveTurn(text, roster).command.intent);
}
