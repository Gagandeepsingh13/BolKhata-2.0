import test from "node:test";
import assert from "node:assert/strict";

import { tokenize, parseAmount, readNumber } from "../../lib/intent/normalize.js";
import { resolveTurn } from "../../lib/intent/resolve.js";
import { validateCommand } from "../../lib/intent/validate.js";
import { COMMAND_FIELDS } from "../../lib/types.js";

const amountOf = (text) => parseAmount(tokenize(text)).amount;

const ROSTER = [
  { id: "r1", name: "Ramesh", note: "mistri", balance: 300, lastActivityAt: 1 },
  { id: "r2", name: "Ramesh", note: "chhota", balance: 0, lastActivityAt: 2 },
  { id: "s1", name: "Sunil", note: "", balance: -200, lastActivityAt: 3 },
];
const resolve = (text, roster = ROSTER) => resolveTurn(text, roster);

test("number words: the table from the design", () => {
  const cases = [
    ["dedh sau", 150],
    ["dhai sau", 250],
    ["paanch sau", 500],
    ["ek hazaar paanch sau", 1500],
    ["do sau pacchas", 250],
    ["do sau pachas", 250],
    ["डेढ़ सौ", 150],
    ["ढाई सौ", 250],
    ["१८०", 180],
    ["सवा सौ", 125],
    ["ek lakh", 100000],
  ];
  for (const [text, expected] of cases) {
    assert.equal(amountOf(text), expected, text);
  }
});

test("Devanagari keeps vowel signs when tokenised", () => {
  assert.deepEqual(tokenize("सुनील को १८० उधार"), ["सुनील", "को", "180", "उधार"]);
  assert.deepEqual(tokenize("डेढ़ सौ"), ["डेढ़", "सौ"]);
});

test("quantities are not money; line amounts are summed; totals must agree", () => {
  assert.equal(amountOf("2 kilo chini 180 rupaye"), 180);
  assert.equal(amountOf("chini 180 aur tel 120"), 300);
  assert.equal(amountOf("chini 180 aur tel 120 total 300"), 300);
  assert.equal(parseAmount(tokenize("chini 180 aur tel 120 total 400")).error, "total_mismatch");
});

test("last stated amount wins after nahi", () => {
  assert.equal(amountOf("180 nahi 280"), 280);
  assert.equal(amountOf("180"), 180);
});

test("readNumber returns null on non-numbers", () => {
  assert.equal(readNumber(["chini"], 0), null);
});

test("credit, payment, balance, reminder, summary resolve", () => {
  assert.equal(resolve("Sunil ko 500 udhaar").command.intent, "add_credit");
  assert.equal(resolve("Sunil ne 500 diye").command.intent, "record_payment");
  assert.equal(resolve("Sunil ne 500 jama kiye").command.intent, "record_payment");
  assert.equal(resolve("Sunil ka kitna baaki").command.intent, "check_balance");
  assert.equal(resolve("Sunil ko reminder bhej do").command.intent, "send_reminder");
  assert.equal(resolve("aaj ka hisaab").command.intent, "daily_summary");
});

test("Devanagari sentences resolve end to end", () => {
  const r = resolve("सुनील को १८० उधार");
  assert.equal(r.command.intent, "add_credit");
  assert.equal(r.command.amount, 180);
  assert.equal(r.customerId, "s1");
  assert.equal(resolve("सुनील ने ५०० जमा किए").command.intent, "record_payment");
  assert.equal(resolve("सुनील का कितना बाकी").command.intent, "check_balance");
});

test("direction: ko credit, ne payment, bare verb refused, two directions refused", () => {
  assert.equal(resolve("Sunil ko 500 diye").command.intent, "add_credit");
  assert.equal(resolve("Sunil ne 500 diye").command.intent, "record_payment");
  const bare = resolve("Sunil 500 diye");
  assert.equal(bare.command.intent, "error");
  assert.equal(bare.hint, "no_direction");
  assert.equal(resolve("Sunil ko 500 udhaar jama").hint, "two_directions");
});

test("identity: a shared name asks which one", () => {
  const r = resolve("Ramesh ko 500 udhaar");
  assert.equal(r.command.intent, "clarify");
  assert.equal(r.hint, "ambiguous_customer");
  assert.deepEqual(r.candidates.map((c) => c.id).sort(), ["r1", "r2"]);
  assert.equal(r.command.amount, 500, "the amount rides along so one tap applies it");
});

test("identity: the note picks the customer and the id travels", () => {
  const mistri = resolve("Ramesh mistri ko 500 udhaar");
  assert.equal(mistri.command.intent, "add_credit");
  assert.equal(mistri.customerId, "r1");
  const chhota = resolve("chhota Ramesh ka kitna baaki");
  assert.equal(chhota.customerId, "r2");
});

test("identity: name+note colliding with a full name is a tie", () => {
  const roster = [
    { id: "a", name: "Ramesh", note: "mistri", balance: 0 },
    { id: "b", name: "Ramesh Mistri", note: "", balance: 0 },
  ];
  const r = resolve("Ramesh mistri ko 100 udhaar", roster);
  assert.equal(r.command.intent, "clarify");
  assert.equal(r.candidates.length, 2);
});

test("identity: a longer full name wins over its prefix", () => {
  const roster = [
    { id: "a", name: "Ramesh", note: "", balance: 0 },
    { id: "b", name: "Ramesh Kumar", note: "", balance: 0 },
  ];
  assert.equal(resolve("Ramesh Kumar ko 100 udhaar", roster).customerId, "b");
});

test("unknown customer: mutating -> create offer, read-only -> error", () => {
  const create = resolve("Mohan ko 200 udhaar");
  assert.equal(create.command.intent, "clarify");
  assert.equal(create.hint, "new_customer");
  assert.equal(create.command.customer_name, "Mohan");
  assert.equal(create.action, "add_credit");
  assert.equal(resolve("Mohan ka kitna baaki").hint, "unknown_customer");
});

test("guards: two customers, missing amount, missing name, ceiling, out of domain", () => {
  assert.equal(resolve("Ramesh mistri 180 aur Sunil 120 udhaar").hint, "two_customers");
  assert.equal(resolve("Sunil ko udhaar").hint, "missing_amount");
  assert.equal(resolve("500 udhaar").hint, "missing_name");
  assert.equal(resolve("Sunil ko 2000000 udhaar").hint, "invalid_amount");
  assert.equal(resolve("hello kaise ho").hint, "out_of_domain");
  assert.equal(resolve("").hint, "empty");
});

test("amounts are whole rupees", () => {
  assert.equal(resolve("Sunil ko 99.6 udhaar").command.amount, 100);
});

test("items are kept, names and quantities are not items", () => {
  const r = resolve("Sunil ko do kilo chini udhaar 180 rupaye");
  assert.deepEqual(r.command.items, ["chini"]);
});

test("resolver is deterministic and never throws", () => {
  const a = resolve("Ramesh mistri ko dedh sau udhaar");
  const b = resolve("Ramesh mistri ko dedh sau udhaar");
  assert.deepEqual(a, b);
  assert.doesNotThrow(() => resolveTurn(null, null));
  assert.doesNotThrow(() => resolveTurn({ weird: true }, [{ nope: 1 }]));
});

test("every resolver command satisfies the strict six-field schema", () => {
  const sentences = [
    "Sunil ko 500 udhaar", "Sunil ne 500 diye", "Sunil ka kitna baaki",
    "Sunil ko reminder bhej do", "aaj ka hisaab", "Ramesh ko 500 udhaar",
    "Mohan ko 200 udhaar", "hello", "",
  ];
  for (const text of sentences) {
    const { command } = resolve(text);
    assert.deepEqual(Object.keys(command).sort(), [...COMMAND_FIELDS].sort(), text);
    assert.equal(validateCommand(command).ok, true, `${text}: ${validateCommand(command).errors}`);
  }
});

test("validator rejects extra fields, missing fields and wrong scripts", () => {
  const good = resolve("Sunil ko 500 udhaar").command;
  assert.equal(validateCommand({ ...good, extra: 1 }).ok, false);
  const { amount, ...noAmount } = good;
  assert.equal(validateCommand(noAmount).ok, false);
  assert.equal(validateCommand({ ...good, spoken_reply: "latin only {amount} {balance}" }).ok, false);
  assert.equal(validateCommand({ ...good, display_reply: "केवल देवनागरी" }).ok, false);
  assert.equal(validateCommand({ ...good, spoken_reply: "{customer} बाकी {balance}" }).ok, false, "credit needs {amount}");
});

test("\"do\" after an amount is the verb give, never +2", () => {
  for (const text of ["Sunil ko 500 do", "सुनील को 500 दो", "सुनील को ₹500 दे दो", "Sunil ko 500 udhaar likh do", "Sunil ko paanch sau do"]) {
    const r = resolve(text);
    assert.equal(r.command.amount, 500, text);
    assert.equal(r.command.intent, "add_credit", text);
  }
  assert.equal(amountOf("do sau"), 200);
  assert.equal(amountOf("do rupaye"), 2);
  assert.equal(amountOf("paanch sau do rupaye"), 502);
});

test("thousands separators and half/quarter words", () => {
  assert.equal(amountOf("₹1,500"), 1500);
  assert.equal(amountOf("1,50,000"), 150000);
  assert.equal(amountOf("साढ़े पांच सौ"), 550);
  assert.equal(amountOf("saadhe teen sau"), 350);
  assert.equal(amountOf("sava do sau"), 225);
  assert.equal(amountOf("paune do sau"), 175);
  assert.equal(amountOf("sava sau"), 125);
  assert.equal(amountOf("dedh sau"), 150);
});

test("everyday Hindi phrasings from the browser recogniser", () => {
  assert.equal(resolve("सुनील से 500 मिले").command.intent, "record_payment");
  assert.equal(resolve("सुनील का कितना उधार है").command.intent, "check_balance");
  assert.equal(resolve("सुनील का बकाया बताओ").command.intent, "check_balance");
  assert.equal(resolve("सुनील 500").hint, "no_direction");
  assert.deepEqual(resolve("सुनील ने 200 जमा किए").command.items, []);
  assert.deepEqual(resolve("Sunil ne 100 jama kiye").command.items, []);
});
