/**
 * Hinglish/Devanagari text normalisation and number extraction.
 * Pure functions only — no DOM, no storage, no network.
 */

const INDIC_DIGITS =
  /[\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F]/g;

const UNITS = {
  // Hinglish
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5,
  chhe: 6, chhah: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10,
  gyarah: 11, barah: 12, terah: 13, chaudah: 14, pandrah: 15,
  solah: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20,
  ikees: 21, bais: 22, teis: 23, chaubis: 24, pachees: 25,
  chhabbis: 26, sattais: 27, atthais: 28, untis: 29, tees: 30,
  ikattis: 31, battis: 32, taintis: 33, chauntis: 34, paintis: 35,
  chhattis: 36, saintis: 37, adtis: 38, unchalis: 39, chalis: 40,
  iktalis: 41, bayalis: 42, taintalis: 43, chavalis: 44, paintalis: 45,
  chhiyalis: 46, saintalis: 47, adtalis: 48, unchas: 49, pachas: 50,
  // Common recogniser / typing variants
  pacchas: 50, pachaas: 50, pachchas: 50, chalees: 40, pachis: 25, tin: 3,
  ikyavan: 51, bavan: 52, tirpan: 53, chauvan: 54, pachpan: 55,
  chhappan: 56, sattavan: 57, atthavan: 58, unsath: 59, saath: 60,
  iksath: 61, basath: 62, tirsath: 63, chausath: 64, paisath: 65,
  chhiyasath: 66, sarsath: 67, arsath: 68, unhattar: 69, sattar: 70,
  ikhattar: 71, bahattar: 72, tihattar: 73, chauhattar: 74,
  pachhattar: 75, chhihattar: 76, satahattar: 77, athhattar: 78,
  unyasi: 79, assi: 80, ikyasi: 81, bayasi: 82, tirasi: 83,
  chaurasi: 84, pachasi: 85, chhiyasi: 86, satasi: 87, athasi: 88,
  navasi: 89, nabbe: 90, ikyanve: 91, banve: 92, tiranve: 93,
  chauranve: 94, pachanve: 95, chhiyanve: 96, satanve: 97,
  atthanve: 98, ninanve: 99,

  // English
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,

  // Devanagari
  एक: 1, दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5, छह: 6, छः: 6,
  सात: 7, आठ: 8, नौ: 9, दस: 10, ग्यारह: 11, बारह: 12, तेरह: 13,
  चौदह: 14, पंद्रह: 15, सोलह: 16, सत्रह: 17, अठारह: 18, उन्नीस: 19,
  बीस: 20, इक्कीस: 21, बाईस: 22, तेईस: 23, चौबीस: 24, पच्चीस: 25,
  छब्बीस: 26, सत्ताईस: 27, अट्ठाईस: 28, उनतीस: 29, तीस: 30,
  चालीस: 40, पचास: 50, साठ: 60, सत्तर: 70, अस्सी: 80, नब्बे: 90,
};

const FRACTIONS = {
  dedh: 1.5, "डेढ़": 1.5, dhai: 2.5, "ढाई": 2.5,
  sava: 1.25, "सवा": 1.25, paune: 0.75, "पौने": 0.75,
  aadha: 0.5, adha: 0.5, "आधा": 0.5, aadhi: 0.5,
  paav: 0.25, "पाव": 0.25,
};

const MULTIPLIERS = {
  sau: 100, "सौ": 100,
  hazaar: 1000, hazar: 1000, hajar: 1000, "हज़ार": 1000, "हजार": 1000,
  lakh: 100000, "लाख": 100000,
  hundred: 100, thousand: 1000,
};

/** "twenty five" is one number. */
const EN_TENS = new Set(["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]);
const EN_ONES = new Set(["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]);

/** "saadhe paanch" = 5.5, "sava do" = 2.25, "paune teen" = 2.75. */
const MODIFIERS = {
  saadhe: 0.5, sadhe: 0.5, "साढ़े": 0.5, "साढे": 0.5,
  sava: 0.25, sawa: 0.25, "सवा": 0.25,
  paune: -0.25, "पौने": -0.25,
};

/** "do" / "दो" is usually the verb "give" ("500 likh do"), not the number 2. */
const GIVE_WORDS = new Set(["do", "दो"]);

/** Units that make a preceding number a quantity, not a rupee amount. */
export const QUANTITY_UNITS = new Set([
  "kilo", "kilo", "kg", "gram", "gram", "gm", "g", "litre", "liter", "ltr",
  "ml", "packet", "pkt", "piece", "pieces", "pcs", "dozen", "darjan",
  "peti", "bori", "thaila", "dibba", "botal", "bottle", "dabba", "pack",
  "किलो", "ग्राम", "लीटर", "पैकेट", "पीस", "दर्जन", "पेटी", "बोरी",
  "थैला", "डिब्बा", "बोतल",
]);

export const CURRENCY_WORDS = new Set([
  "rupaye", "rupaya", "rupee", "rupees", "rs", "rupees", "paisa", "paise",
  "रुपये", "रुपया", "रुपए", "पैसा", "पैसे",
]);

const STOPWORDS = new Set([
  // postpositions / particles
  "ko", "ne", "ka", "ki", "ke", "se", "mein", "me", "par", "tak", "aur",
  "ya", "bhi", "hi", "to", "na", "nahi", "nahin", "haan", "ji",
  // verbs and intent words
  "udhaar", "udhar", "udhaari", "jama", "jamaa", "diye", "diya", "de",
  "dena", "do", "di", "liye", "liya", "le", "lena", "li", "wapas",
  "wapis", "mila", "mil gaya", "bhej", "bhejo", "bhejdo", "kar", "karo",
  "kardo", "likh", "likho", "likhdo", "chadhao", "chadha", "jod",
  "reminder", "yaad", "dila", "dilado", "kitna", "kitne", "kitni",
  "baaki", "baki", "hisaab", "hisab", "summary", "total", "aaj", "kal",
  "abhi", "hai", "hain", "tha", "the", "thi", "koi", "kuch", "please",
  "bata", "batao", "batado", "sun", "suno", "mera", "mere", "uska",
  "kiya", "kiye", "kiy", "gaya", "gaye", "gayi", "aaya", "aya", "aaye", "aa",
  "mile", "mil", "dijiye", "ghata", "ghatao", "kaat", "kaato", "badha", "badhao", "dedo", "dediya", "dediye", "khata", "khate", "naam",
  "rakam", "hua", "hue", "udhaari", "bakaya", "bakaaya",
  "uske", "iska", "iske", "ka", "ki", "ke", "wala", "wali",
  // Devanagari
  "को", "ने", "का", "की", "के", "से", "में", "पर", "तक", "और", "या",
  "भी", "ही", "तो", "ना", "नहीं", "हाँ", "जी", "उधार", "उधर", "जमा",
  "दिए", "दिया", "दे", "देना", "दो", "दी", "लिए", "लिया", "ले", "लेना",
  "ली", "वापस", "मिला", "भेज", "भेजो", "कर", "करो", "लिख", "लिखो",
  "रिमाइंडर", "याद", "दिला", "कितना", "कितने", "कितनी", "बाकी",
  "हिसाब", "आज", "कल", "अभी", "है", "हैं", "था", "थे", "थी", "कोई",
  "कुछ", "बताओ", "सुनो", "मेरा", "मेरे", "उसका", "उसके", "इसका",
  "इसके", "वाला", "वाली", "किया", "किए", "किये", "गया", "गए", "गये", "गई",
  "आया", "आए", "आये", "आ", "मिले", "मिल", "दीजिए", "दें", "देदो", "खाता",
  "खाते", "नाम", "रकम", "हुआ", "हुए", "उधारी", "बकाया", "इसका", "उसकी",
  "मेरी", "इसकी", "घटा", "घटाओ", "काट", "काटो", "चढ़ा", "चढ़ाओ", "बढ़ा",
  "बढ़ाओ", "मत", "अगर", "दिये", "लिये", "लीजिए", "अभी", "भाई", "अरे", "घटाता",
  "bhai", "arre", "are", "wala", "वाला", "क्या", "kya", "चाहिए", "chahiye", "शायद", "shayad", "कम", "kam", "paid",
]);

/**
 * Pronouns, fillers and everyday verbs. They can never be a *new* customer's
 * name or a line item ("इसमें से 50 घटा दो" names nobody). This does not affect
 * matching customers who already exist.
 */
export const NOT_NAME = new Set(
  (
    "this these list monthly weekly month week last लिस्ट सूची ऐड एड पेड पेमेंट क्रेडिट अकाउंट टोटल बैलेंस रिपोर्ट समरी महीना महीने महिना महिने मंथ हफ्ता हफ्ते हफ़्ता हफ़्ते सप्ताह वीक भेजो भेज भेजना व्हाट्सएप व्हाट्सऐप वाट्सएप टेलीग्राम शेयर पर पे कुल पूरा सब सबका इस हुआ month monthly week weekly mahina mahine hafta hafte report kul total balance poora pura sabka share bhejna whatsapp telegram dues pending summary " +
    "add to from for of the on in paid pays pay received receive repaid returned cleared credit credited owes owe took borrowed how much does what is are please today balance due remind reminder summary total report gave given back tab account rupees rupee worth and my his her their has have he she they show send whatsapp payment money put not dont don never if maybe will tomorrow should tell give take " +
    "main mai me mein mujhe mujhko mera meri mere hum hame hamein hamara tum tumhe aap aapka apna apne apni " +
    "yeh ye woh wo vo voh is us in un isme ismein usme usmein isse usse iska iski iske uska uski uske " +
    "inka inki inke unka unki unke isko usko inko unko ise use inhe unhe yahan yaha yahaan wahan waha " +
    "koi kisi kisko kiska sab kuch wala wali wale vale vala " +
    "haan han ji achha acha accha theek thik chalo phir fir ab abhi arre arey are suno zara jara ek kaam " +
    "please bas aur bhi toh to na yaar bhai ok okay aaj kal parso " +
    "add likh likhna likho lena le lo do dena de karo karna kar karke jodo jod daal dalo dal rakh rakho " +
    "saman samaan saaman paise paisa rakam hisab hisaab " +
    "मैं में मुझे मुझको मेरा मेरी मेरे हम हमें हमारा तुम तुम्हें आप आपका अपना अपने अपनी " +
    "यह ये वह वो इस उस इन उन इसमें उसमें इनमें उनमें इससे उससे इसका इसकी इसके उसका उसकी उसके " +
    "इनका इनकी इनके उनका उनकी उनके इसको उसको इनको उनको इसे उसे इन्हें उन्हें यहाँ यहां वहाँ वहां " +
    "कोई किसी किसको किसका सब कुछ वाला वाली वाले " +
    "हाँ हां जी अच्छा ठीक चलो फिर अब अभी अरे सुनो जरा ज़रा एक काम बस और भी तो ना यार भाई आज कल परसों " +
    "लिख लिखना लिखो लेना ले लो दो देना दे करो करना कर करके जोड़ जोड़ो डाल डालो रख रखो " +
    "सामान समान पैसे पैसा रकम हिसाब"
  )
    .normalize("NFC")
    .split(" ")
);

const DEV_CONSONANTS = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "ng",
  च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n",
  ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "ph", ब: "b", भ: "bh", म: "m",
  य: "y", र: "r", ल: "l", व: "v", श: "sh", ष: "sh", स: "s", ह: "h",
  ज़: "z", फ़: "f", क़: "q", ख़: "kh", ग़: "g", ड़: "r", ढ़: "rh",
};

const DEV_VOWELS = {
  अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo", ऋ: "ri",
  ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऑ: "o",
};

const DEV_MATRAS = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri",
  "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o",
};

const DEV_SIGNS = { "ं": "n", "ँ": "n", "ः": "h", "्": "" };

/**
 * Rough Devanagari -> Latin transliteration. Good enough for name matching,
 * not for display. Android Chrome may return either script for hi-IN.
 */
export function transliterateDevanagari(text) {
  const chars = [...String(text)];
  let out = "";

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];

    if (Object.hasOwn(DEV_CONSONANTS, ch)) {
      out += DEV_CONSONANTS[ch];
      const next = chars[i + 1];
      const hasMatra = next && Object.hasOwn(DEV_MATRAS, next);
      const hasVirama = next === "्";
      if (!hasMatra && !hasVirama) out += "a";
      continue;
    }

    if (Object.hasOwn(DEV_MATRAS, ch)) {
      out += DEV_MATRAS[ch];
      continue;
    }

    if (Object.hasOwn(DEV_VOWELS, ch)) {
      out += DEV_VOWELS[ch];
      continue;
    }

    if (Object.hasOwn(DEV_SIGNS, ch)) {
      out += DEV_SIGNS[ch];
      continue;
    }

    out += ch;
  }

  return out;
}

/**
 * Vowel-stripped consonant key so "Ramesh", "ramesh" and "रमेश" agree,
 * and so English spellings like "Sunil"/"सुनील" still meet.
 */
export function phoneticKey(word) {
  const original = String(word ?? "").normalize("NFC").toLowerCase().trim();
  let s = original;
  s = transliterateDevanagari(s);
  s = s.replace(/[^a-z]/g, "");
  s = s
    .replace(/ph/g, "f")
    .replace(/chh/g, "c")
    .replace(/ch/g, "c")
    .replace(/sh/g, "s")
    .replace(/th/g, "t")
    .replace(/dh/g, "d")
    .replace(/gh/g, "g")
    .replace(/kh/g, "k")
    .replace(/bh/g, "b")
    .replace(/jh/g, "j")
    .replace(/v/g, "w")
    .replace(/z/g, "j")
    .replace(/q/g, "k")
    .replace(/x/g, "ks");
  s = s.replace(/[aeiou]/g, "");
  s = s.replace(/(.)\1+/g, "$1");
  // Nothing left to compare (another script, or vowels only): the word itself
  // is the key. An empty key would make every such name match every sentence.
  return s || (original ? "~" + original : "");
}

const DIRECTION_CREDIT = new Set([
  "udhaar", "udhar", "udhaari", "उधार", "उधर", "उधारी",
  "chadha", "chadhao", "chadhado", "चढ़ा", "चढ़ाओ", "badha", "badhao", "बढ़ा", "बढ़ाओ",
  "credit", "credited", "borrowed", "took", "owes", "tab",
]);
const TOOK = new Set(["liya", "liye", "li", "लिया", "लिए", "ली"]);
const LE = new Set(["le", "ले"]);
const WENT = new Set(["gaya", "gaye", "gayi", "gya", "गया", "गए", "गये", "गई", "गयी"]);
// Refusals, conditions, questions, guesses and wishes are not instructions.
const NEGATORS = new Set([
  "mat", "मत", "agar", "अगर", "kya", "क्या", "chahiye", "chaahiye", "चाहिए", "shayad", "शायद",
  "not", "dont", "don", "never", "if", "maybe", "will", "tomorrow", "should",
]);
const DIRECTION_PAYMENT = new Set([
  "jama", "jamaa", "जमा", "wapas", "wapis", "वापस", "liye", "liya",
  "ले", "लिया", "लिए", "mila", "मिला", "mile", "मिले", "mil", "मिल",
  "ghata", "ghatao", "ghatado", "घटा", "घटाओ", "kaat", "kaato", "काट", "काटो",
  "chuka", "chukaye", "chukaya", "चुका", "चुकाए", "चुकाया", "चुकाये", "paid",
  "pays", "received", "repaid", "returned", "cleared",
]);

/** Normalise to lowercase, Arabic digits, single spaces, no punctuation. */
export function normalizeText(input) {
  if (input == null) return "";
  let s = String(input).normalize("NFC").toLowerCase();

  // Indian-script digits -> Arabic digits. Every Indic block keeps its
  // digits at offset x6..xF, so the value is the low nibble minus six.
  s = s.replace(INDIC_DIGITS, (ch) => String((ch.charCodeAt(0) & 0x0f) - 6));

  // Thousands separators ("1,500", "1,50,000") belong to one number.
  s = s.replace(/(\d),(?=\d)/g, "$1");

  // Keep dots that sit between digits, drop everything else.
  // \p{M} keeps Devanagari vowel signs, anusvara, virama and nukta: without it
  // "सुनील" would shatter into "स न ल".
  s = s.replace(/(\d)\.(\d)/g, "$1\u0001$2");
  s = s.replace(/[^\p{L}\p{M}\p{N}\s\u0001]/gu, " ");
  s = s.replace(/\u0001/g, ".");
  s = s.replace(/\s+/g, " ").trim();

  return s;
}

export function tokenize(input) {
  const text = normalizeText(input);
  return text ? text.split(" ") : [];
}

function isNumericToken(tok) {
  return /^\d+(\.\d+)?$/.test(tok);
}

/**
 * Read one compound number expression starting at `i`.
 * Returns null when the token is not numeric.
 */
export function readNumber(tokens, i) {
  let total = 0;
  let current = 0;
  let j = i;
  let consumed = false;
  // A plain value (unit or digits) may only be followed by a multiplier:
  // "paanch sau" is one number, "500 5" is two.
  let plain = false;

  const isValue = (tok) => Object.hasOwn(UNITS, tok) || isNumericToken(tok);
  const startsAmount = (tok) =>
    Boolean(tok) && (Object.hasOwn(MULTIPLIERS, tok) || CURRENCY_WORDS.has(tok) || QUANTITY_UNITS.has(tok));

  while (j < tokens.length) {
    const tok = tokens[j];

    // "do" counts as 2 only before a multiplier, currency or quantity word.
    if (GIVE_WORDS.has(tok) && !startsAmount(tokens[j + 1])) break;

    if (Object.hasOwn(MODIFIERS, tok) && tokens[j + 1] && isValue(tokens[j + 1])) {
      if (plain) break;
      const next = tokens[j + 1];
      current += (isNumericToken(next) ? Number(next) : UNITS[next]) + MODIFIERS[tok];
      consumed = true;
      plain = true;
      j += 2;
      continue;
    }
    if (Object.hasOwn(MODIFIERS, tok) && Object.hasOwn(MULTIPLIERS, tokens[j + 1] ?? "")) {
      // "sava sau" 125, "paune do" handled above; bare modifier means 1 +/- x.
      if (plain) break;
      current += 1 + MODIFIERS[tok];
      consumed = true;
      plain = true;
      j += 1;
      continue;
    }
    if (Object.hasOwn(FRACTIONS, tok)) {
      if (plain) break;
      current += FRACTIONS[tok];
      consumed = true;
      plain = true;
      j += 1;
      continue;
    }
    if (isValue(tok)) {
      if (plain && !(EN_ONES.has(tok) && EN_TENS.has(tokens[j - 1]))) break;
      current += isNumericToken(tok) ? Number(tok) : UNITS[tok];
      consumed = true;
      plain = true;
      j += 1;
      continue;
    }
    if (Object.hasOwn(MULTIPLIERS, tok)) {
      // "sau do sau" is two amounts, not (102 x 100).
      if (MULTIPLIERS[tok] === 100 && current >= 100) break;
      const base = current || 1;
      const mult = MULTIPLIERS[tok];
      if (mult >= 1000) {
        total += base * mult;
        current = 0;
      } else {
        current = base * mult;
      }
      consumed = true;
      plain = false;
      j += 1;
      continue;
    }
    break;
  }

  if (!consumed) return null;
  return { value: total + current, start: i, end: j };
}

/**
 * Every number expression in the token list, with quantity detection.
 * @returns {Array<{value:number,start:number,end:number,quantity:boolean}>}
 */
export function findNumbers(tokens) {
  const found = [];
  let i = 0;
  while (i < tokens.length) {
    const num = readNumber(tokens, i);
    if (!num) {
      i += 1;
      continue;
    }
    const after = tokens[num.end];
    const quantity = Boolean(after && QUANTITY_UNITS.has(after));
    found.push({ ...num, quantity });
    i = num.end;
  }
  return found;
}

function sum(values) {
  return values.reduce((a, b) => a + b, 0);
}

/**
 * Extract the rupee amount from a token list.
 * @returns {{amount:number|null, error:string|null, numbers:Array}}
 */
export function parseAmount(tokens) {
  let numbers = findNumbers(tokens);

  // "180 nahi 280" — the correction after the last "nahi" wins.
  const correction = Math.max(
    tokens.lastIndexOf("nahi"),
    tokens.lastIndexOf("nahin"),
    tokens.lastIndexOf("नहीं")
  );
  if (correction >= 0) {
    const after = numbers.filter((n) => n.start > correction);
    if (after.length) numbers = after;
  }

  const rupee = numbers.filter((n) => !n.quantity);
  if (!rupee.length) return { amount: null, error: null, numbers };

  // "1.500" is a misheard number, not one and a half rupees.
  if (tokens.some((tok) => /^\d+\.\d{3,}$/.test(tok))) {
    return { amount: null, error: "vague_amount", numbers };
  }

  // "sau do sau", "500 600": two amounts side by side is a guess, not a sum.
  if (rupee.some((n, i) => i > 0 && rupee[i - 1].end === n.start)) {
    return { amount: null, error: "vague_amount", numbers };
  }

  const rounded = (value) => Math.round(value * 100) / 100;

  // "chini 180 aur tel 120, total 300" — an explicit total must agree.
  const totalIdx = tokens.findIndex((tok) => tok === "total" || tok === "कुल");
  if (totalIdx >= 0) {
    const totalNum = rupee.find((n) => n.start > totalIdx);
    const parts = rupee.filter((n) => n.start < totalIdx);
    if (totalNum && parts.length) {
      const partsSum = sum(parts.map((n) => n.value));
      if (Math.abs(partsSum - totalNum.value) > 0.001) {
        return { amount: null, error: "total_mismatch", numbers };
      }
      return { amount: rounded(totalNum.value), error: null, numbers };
    }
    if (totalNum) return { amount: rounded(totalNum.value), error: null, numbers };
  }

  return { amount: rounded(sum(rupee.map((n) => n.value))), error: null, numbers };
}

/**
 * Leftover content words become line items.
 * @param {string[]} tokens
 * @param {{numbers:Array, extraStop?:Set<string>}} opts
 */
export function extractItems(tokens, { numbers = [], extraStop, extraStopKeys } = {}) {
  const covered = new Set();
  for (const n of numbers) {
    for (let i = n.start; i < n.end; i += 1) covered.add(i);
  }

  const items = [];
  tokens.forEach((tok, i) => {
    if (covered.has(i)) return;
    if (STOPWORDS.has(tok) || NOT_NAME.has(tok)) return;
    if (CURRENCY_WORDS.has(tok)) return;
    if (QUANTITY_UNITS.has(tok)) return;
    if (extraStop && extraStop.has(tok)) return;
    if (extraStopKeys && extraStopKeys.has(phoneticKey(tok))) return;
    if (tok.length < 2) return;
    if (/^\d/.test(tok)) return;
    items.push(tok);
  });

  return [...new Set(items)];
}

/** "udhaar"/"jama" win; otherwise ko => credit, ne => payment; bare verb => null. */
export function detectDirection(tokens) {
  // "saman le gaya" = the customer took goods: credit, not a payment.
  const took = tokens.some((tok, i) => LE.has(tok) && WENT.has(tokens[i + 1]));
  // "Ramesh ne 500 liye" = Ramesh took; "Ramesh se 500 liye" = shopkeeper
  // received. With "ne" and no "se", "liye" is not read as a payment.
  const hasNeMarker = tokens.some((tok) => tok === "ne" || tok === "ने");
  const hasSe = tokens.some((tok) => tok === "se" || tok === "से");
  const neTook = hasNeMarker && !hasSe && tokens.some((tok) => TOOK.has(tok));

  // "40 kam kar do" reduces what is owed.
  const reduce = tokens.some(
    (tok, i) => (tok === "kam" || tok === "कम") && /^(kar|kr|कर)/.test(tokens[i + 1] ?? "")
  );
  const credit = took || tokens.some((tok) => DIRECTION_CREDIT.has(tok));
  const payment = reduce || tokens.some(
    (tok) =>
      DIRECTION_PAYMENT.has(tok) && !((took || neTook) && (LE.has(tok) || TOOK.has(tok)))
  );
  if (neTook && !credit && !payment) return { direction: null, reason: "no_direction" };

  if (credit && payment) return { direction: null, reason: "two_directions" };
  if (credit) return { direction: "credit", reason: null };
  if (payment) return { direction: "payment", reason: null };

  const hasKo = tokens.some((tok) => tok === "ko" || tok === "को");
  const hasNe = tokens.some((tok) => tok === "ne" || tok === "ने");
  if (hasKo && hasNe) return { direction: null, reason: "two_directions" };
  if (hasKo) return { direction: "credit", reason: null };
  if (hasNe) return { direction: "payment", reason: null };

  return { direction: null, reason: "no_direction" };
}

/**
 * True when the words say *not* to record it, or make it conditional.
 * "80 nahi 90" is a correction, so a "nahi" followed by a number is not one.
 */
export function isNegated(tokens) {
  if (tokens.some((tok) => NEGATORS.has(tok))) return true;
  const last = Math.max(tokens.lastIndexOf("nahi"), tokens.lastIndexOf("nahin"), tokens.lastIndexOf("नहीं"));
  return last >= 0 && !findNumbers(tokens.slice(last + 1)).length;
}

export function hasWord(tokens, words) {
  return tokens.some((tok) => words.includes(tok));
}

export const WORDS = {
  balance: ["baaki", "baki", "hisaab", "hisab", "बाकी", "हिसाब"],
  reminder: ["reminder", "रिमाइंडर", "yaad", "याद"],
  summary: ["aaj", "आज"],
  summaryTail: ["hisaab", "hisab", "udhaar", "jama", "summary", "हिसाब", "उधार", "जमा"],
  question: ["kitna", "kitne", "kitni", "कितना", "कितने", "कितनी"],
};

export function isStopword(tok) {
  return STOPWORDS.has(tok);
}
