import test from "node:test";
import assert from "node:assert/strict";

import { resolveTurn } from "../../lib/intent/resolve.js";
import { understand } from "../../lib/intent/understand.js";
import { parseAmount, tokenize, phoneticKey } from "../../lib/intent/normalize.js";
import { renderReply } from "../../lib/speech/numerals.js";
import { TEMPLATES_EN, TEMPLATES } from "../../lib/intent/replies.js";
import { PHRASES } from "../../lib/speech/phrases.js";

const roster = [
  { id: "s", name: "Sunil", balance: 500 },
  { id: "t", name: "Sita", balance: 300 },
];
const run = (transcript, people = roster) =>
  understand({ transcript, roster: people, rules: resolveTurn(transcript, people) });

test("names in other scripts never match a different person", () => {
  const people = [
    { id: "bn", name: "রমেশ", balance: 100 },
    { id: "ta", name: "செல்வி", balance: 100 },
  ];
  assert.notEqual(phoneticKey("রমেশ"), phoneticKey("সুনীল"));
  assert.notEqual(phoneticKey("রমেশ"), "");
  const other = resolveTurn("সুনীল ko 500 udhaar", [people[0]]);
  assert.notEqual(other.customerId, "bn", "Sunil must not be saved to Ramesh");
  const own = resolveTurn("রমেশ ko 500 udhaar", people);
  assert.equal(own.customerId, "bn");
});

test("a vowel-only name does not match numbers", () => {
  const r = resolveTurn("Sunil ko 500 udhaar", [...roster, { id: "x", name: "आई", balance: 0 }]);
  assert.equal(r.customerId, "s");
});

test("digits from other Indian scripts are numbers", () => {
  assert.equal(parseAmount(tokenize("৫০")).amount, 50);
  assert.equal(parseAmount(tokenize("௨௫")).amount, 25);
  assert.equal(parseAmount(tokenize("१८०")).amount, 180);
});

test("English number words", () => {
  const amount = (text) => parseAmount(tokenize(text)).amount;
  assert.equal(amount("fifty rupees"), 50);
  assert.equal(amount("twenty five"), 25);
  assert.equal(amount("two hundred"), 200);
  assert.equal(amount("one thousand five hundred"), 1500);
  assert.equal(amount("one hundred and fifty"), 150);
});

test("plain English entries and questions", () => {
  const cases = [
    ["Sunil paid 100", "record_payment", "s", 100],
    ["received 200 from Sunil", "record_payment", "s", 200],
    ["Sunil took 80 rupees of rice", "add_credit", "s", 80],
    ["add 120 credit to Sita", "add_credit", "t", 120],
    ["put 300 on Sunil's tab", "add_credit", "s", 300],
    ["how much does Sita owe", "check_balance", "t", null],
    ["send a reminder to Sunil", "send_reminder", "s", null],
    ["today's summary", "daily_summary", null, null],
  ];
  for (const [text, intent, id, amount] of cases) {
    const d = run(text);
    assert.equal(d.kind, "result", `${text}: ${d.kind}`);
    assert.equal(d.result.command.intent, intent, text);
    assert.equal(d.result.customerId ?? null, id, text);
    assert.equal(d.result.command.amount, amount, text);
  }
});

test("English refusals and plans are not saved", () => {
  for (const text of ["don't add 500 to Sunil", "Sunil will pay 200 tomorrow", "if Sita comes ask for 100"]) {
    const d = run(text);
    assert.ok(d.kind === "result" && d.result.command.intent === "error", text);
  }
});

test("a new English name is found, and nameless English asks who", () => {
  assert.equal(run("add 90 credit to Gopal").result.command.customer_name, "Gopal");
  const nameless = run("please add 90 credit");
  assert.equal(nameless.kind, "ask");
  assert.equal(nameless.draft.newName, "");
});

test("chatter with no name or amount is not asked about", () => {
  const d = run("काम करने को बोला था");
  assert.equal(d.kind, "result");
  assert.equal(d.result.hint, "out_of_domain");
});

test("English replies cover every intent and render rupees", () => {
  assert.deepEqual(Object.keys(TEMPLATES_EN).sort(), Object.keys(TEMPLATES).sort());
  assert.equal(
    renderReply(TEMPLATES_EN.check_balance, { customer: "Sita", balance: 300 }, { lang: "en", script: "words" }),
    "Sita owes 300 rupees."
  );
  assert.equal(renderReply("{balance}", { balance: -50 }, { lang: "en" }), "₹50 advance");
  assert.deepEqual(Object.keys(PHRASES.en).sort(), Object.keys(PHRASES.hi).sort());
});
