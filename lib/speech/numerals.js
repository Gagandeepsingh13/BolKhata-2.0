/**
 * Hindi number words and reply-token rendering.
 * Devanagari output is what a hi-IN voice reads correctly.
 */

const ONES = [
  "शून्य", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ",
  "दस", "ग्यारह", "बारह", "तेरह", "चौदह", "पंद्रह", "सोलह", "सत्रह",
  "अठारह", "उन्नीस", "बीस", "इक्कीस", "बाईस", "तेईस", "चौबीस", "पच्चीस",
  "छब्बीस", "सत्ताईस", "अट्ठाईस", "उनतीस", "तीस", "इकतीस", "बत्तीस",
  "तैंतीस", "चौंतीस", "पैंतीस", "छत्तीस", "सैंतीस", "अड़तीस", "उनतालीस",
  "चालीस", "इकतालीस", "बयालीस", "तैंतालीस", "चवालीस", "पैंतालीस",
  "छियालीस", "सैंतालीस", "अड़तालीस", "उनचास", "पचास", "इक्यावन",
  "बावन", "तिरपन", "चौवन", "पचपन", "छप्पन", "सत्तावन", "अट्ठावन",
  "उनसठ", "साठ", "इकसठ", "बासठ", "तिरसठ", "चौंसठ", "पैंसठ", "छियासठ",
  "सड़सठ", "अड़सठ", "उनहत्तर", "सत्तर", "इकहत्तर", "बहत्तर", "तिहत्तर",
  "चौहत्तर", "पचहत्तर", "छिहत्तर", "सतहत्तर", "अठहत्तर", "उन्यासी",
  "अस्सी", "इक्यासी", "बयासी", "तिरासी", "चौरासी", "पचासी", "छियासी",
  "सत्तासी", "अट्ठासी", "नवासी", "नब्बे", "इक्यानवे", "बानवे",
  "तिरानवे", "चौरानवे", "पचानवे", "छियानवे", "सत्तानवे", "अट्ठानवे",
  "निन्यानवे",
];

const DEV_DIGITS = "०१२३४५६७८९";

export function toDevanagariDigits(value) {
  return String(value).replace(/\d/g, (d) => DEV_DIGITS[Number(d)]);
}

/** 180 -> "एक सौ अस्सी" */
export function toHindiWords(value) {
  let n = Math.round(Math.abs(Number(value) || 0));

  if (n < 100) return ONES[n];
  if (n < 1000) {
    const hundreds = Math.floor(n / 100);
    const rest = n % 100;
    return `${ONES[hundreds]} सौ${rest ? " " + ONES[rest] : ""}`;
  }
  if (n < 100000) {
    const thousands = Math.floor(n / 1000);
    const rest = n % 1000;
    return `${toHindiWords(thousands)} हज़ार${rest ? " " + toHindiWords(rest) : ""}`;
  }
  if (n < 10000000) {
    const lakhs = Math.floor(n / 100000);
    const rest = n % 100000;
    return `${toHindiWords(lakhs)} लाख${rest ? " " + toHindiWords(rest) : ""}`;
  }
  const crores = Math.floor(n / 10000000);
  const rest = n % 10000000;
  return `${toHindiWords(crores)} करोड़${rest ? " " + toHindiWords(rest) : ""}`;
}

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

function hinglishAmount(n) {
  const abs = Math.abs(Math.round(n));
  const digits = inr.format(abs);
  return n < 0 ? `₹${digits} advance` : `₹${digits}`;
}

function hindiAmount(n) {
  const abs = Math.abs(Math.round(n));
  const digits = toDevanagariDigits(inr.format(abs));
  return n < 0 ? `${digits} रुपये एडवांस` : `${digits} रुपये`;
}

function spokenAmount(n) {
  const abs = Math.abs(Math.round(n));
  const words = toHindiWords(abs);
  return n < 0 ? `${words} रुपये एडवांस` : `${words} रुपये`;
}

function englishAmount(n, script) {
  const digits = inr.format(Math.abs(Math.round(n)));
  const money = script === "words" ? `${digits} rupees` : `₹${digits}`;
  return n < 0 ? `${money} advance` : money;
}

export const TOKENS = Object.freeze([
  "amount", "balance", "udhaar", "jama", "net", "customer",
]);

/**
 * Replace reply tokens.
 * @param {string} template
 * @param {Record<string, number|string>} values
 * @param {{lang?: "hinglish"|"hi"|"en", script?: "display"|"words"}} [opts]
 */
export function renderReply(template, values, opts = {}) {
  const lang = opts.lang === "hi" || opts.lang === "en" ? opts.lang : "hinglish";
  const script = opts.script === "words" ? "words" : "display";

  return String(template).replace(/\{(\w+)\}/g, (match, key) => {
    if (!TOKENS.includes(key)) {
      throw new Error(`Unknown reply token: {${key}}`);
    }
    if (key === "customer") {
      return String(values.customer ?? "");
    }
    const raw = values[key];
    if (raw == null || Number.isNaN(Number(raw))) {
      throw new Error(`Missing reply token value: {${key}}`);
    }
    const n = Number(raw);
    if (lang === "en") return englishAmount(n, script);
    if (script === "words") return spokenAmount(n);
    return lang === "hi" ? hindiAmount(n) : hinglishAmount(n);
  });
}

/** True when the string contains at least one Devanagari code point. */
export function hasDevanagari(text) {
  return /[\u0900-\u097F]/.test(String(text));
}

/** True when the string contains at least one Latin letter. */
export function hasLatin(text) {
  return /[A-Za-z]/.test(String(text));
}
