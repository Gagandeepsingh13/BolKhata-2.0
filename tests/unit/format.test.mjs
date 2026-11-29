import test from "node:test";
import assert from "node:assert/strict";

import { toHindiWords, renderReply } from "../../lib/speech/numerals.js";
import { formatRupees, formatBalance, dayKey, escapeHtml } from "../../lib/format.js";
import { normalizePhone, prettyPhone } from "../../lib/phone.js";
import { STRINGS, label } from "../../lib/i18n.js";

test("Hindi number words", () => {
  const cases = [
    [1, "एक"], [15, "पंद्रह"], [100, "एक सौ"], [180, "एक सौ अस्सी"],
    [250, "दो सौ पचास"], [1500, "एक हज़ार पाँच सौ"], [100000, "एक लाख"],
  ];
  for (const [n, words] of cases) assert.equal(toHindiWords(n), words, String(n));
});

test("renderReply fills tokens for speech and screen", () => {
  const tpl = "{customer} का बाकी {balance}।";
  assert.equal(renderReply(tpl, { customer: "सुनील", balance: 180 }, { script: "words" }), "सुनील का बाकी एक सौ अस्सी रुपये।");
  assert.equal(renderReply("{balance}", { balance: 1500 }, { lang: "hinglish" }), "₹1,500");
  assert.equal(renderReply("{balance}", { balance: 1500 }, { lang: "hi" }), "१,५०० रुपये");
});

test("a negative balance is spoken as an advance, never as minus", () => {
  assert.equal(renderReply("{balance}", { balance: -500 }, { script: "words" }), "पाँच सौ रुपये एडवांस");
  assert.equal(formatBalance(-500), "₹500 advance");
});

test("unknown or missing tokens are refused, not rendered raw", () => {
  assert.throws(() => renderReply("{bogus}", {}));
  assert.throws(() => renderReply("{amount}", {}));
});

test("rupee formatting uses Indian grouping and whole rupees", () => {
  assert.equal(formatRupees(1500), "₹1,500");
  assert.equal(formatRupees(150000), "₹1,50,000");
  assert.equal(formatRupees(99.6), "₹100");
});

test("dayKey follows local time", () => {
  const d = new Date(2026, 10, 29, 23, 59);
  assert.equal(dayKey(d.getTime()), "2026-11-29");
  assert.equal(dayKey(new Date(2026, 10, 30, 0, 1).getTime()), "2026-11-30");
});

test("escapeHtml neutralises markup", () => {
  assert.equal(escapeHtml(`<img src=x onerror="a">'`), "&lt;img src=x onerror=&quot;a&quot;&gt;&#39;");
});

test("phone numbers are canonical (91 + ten digits) or absent", () => {
  assert.equal(normalizePhone("9876543210"), "919876543210");
  assert.equal(normalizePhone("+91 98765-43210"), "919876543210");
  assert.equal(normalizePhone("919876543210"), "919876543210");
  assert.equal(normalizePhone("09876543210"), "919876543210");
  assert.equal(normalizePhone("91919876543210"), null);
  assert.equal(normalizePhone("abc"), null);
  assert.equal(normalizePhone(""), null);
  assert.equal(prettyPhone("919876543210"), "+91 98765 43210");
});

test("every line exists in Hindi and English, and Hindi is Devanagari", () => {
  const keys = Object.keys(STRINGS.en);
  assert.deepEqual(Object.keys(STRINGS.hi), keys);
  for (const key of keys) {
    assert.ok(STRINGS.en[key] && STRINGS.hi[key], key);
    assert.doesNotMatch(STRINGS.en[key], /[\u0900-\u097F]/, `${key}: English must not contain Devanagari`);
  }
  // Brand and product names may stay in Latin script.
  const latinOk = new Set(["app.aiEngine", "app.aiTag"]);
  for (const key of keys.filter((k) => !latinOk.has(k))) {
    assert.match(STRINGS.hi[key], /[\u0900-\u097F]/, `${key}: Hindi line is not in Devanagari`);
  }
});

test("Hindi labels carry English underneath; English labels do not", () => {
  assert.equal(
    label("app.total", {}, "hi"),
    '<span class="bi">कुल बाकी उधार<small lang="en">Total to collect</small></span>'
  );
  assert.equal(label("app.total", {}, "en"), "Total to collect");
  assert.match(label("held.nothingDue", { name: "<b>" }, "hi"), /&lt;b&gt;/, "values are escaped");
  assert.equal(label("sheet.saved", { kind: (code) => (code === "en" ? "Received" : "जमा") }, "en"), "Received saved");
});
