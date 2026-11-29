import test from "node:test";
import assert from "node:assert/strict";

import { resolveTurn } from "../../lib/intent/resolve.js";
import { understand, answerDraft, draftComplete } from "../../lib/intent/understand.js";

const roster = [
  { id: "m", name: "महेश", balance: 500 },
  { id: "r1", name: "Ramesh", note: "mistri", balance: 0 },
  { id: "r2", name: "Ramesh", note: "chhota", balance: 0 },
];
const run = (transcript, ai = null) => understand({ transcript, roster, rules: resolveTurn(transcript, roster), ai });
const ai = (intent, customer_name, amount, items = []) => ({ intent, customer_name, amount, items });

test("agreement saves; the AI alone only proposes", () => {
  const both = run("महेश को 50 उधार", ai("add_credit", "महेश", 50));
  assert.equal(both.confirm, false);
  assert.equal(both.result.customerId, "m");
  const aiOnly = run("महेश के नाम पे 150 लिख लो", ai("add_credit", "महेश", 150));
  assert.equal(aiOnly.confirm, true);
  assert.equal(aiOnly.result.command.amount, 150);
});

test("a different direction or amount is asked, never saved", () => {
  const dir = run("महेश को 50 उधार", ai("record_payment", "महेश", 50));
  assert.equal(dir.kind, "ask");
  assert.equal(dir.draft.direction, null);
  assert.equal(dir.draft.amount, 50);
  const amount = run("महेश को 120 उधार", ai("add_credit", "महेश", 122));
  assert.equal(amount.kind, "ask");
  assert.deepEqual(amount.draft.amountOptions, [122, 120]);
});

test("an unsure AI stops a rules save", () => {
  const r = run("महेश को 50 उधार", ai("unknown", "महेश", 50));
  assert.equal(r.kind, "ask");
});

test("a garbled AI spelling cannot create a wrong customer: heard words win", () => {
  const r = run("महेश को 80 उधार", ai("add_credit", "तेश", 80));
  assert.equal(r.result.customerId, "m");
});

test("the AI cannot pick between two people with one name", () => {
  const r = run("Ramesh ko 90 udhaar", ai("add_credit", "Ramesh", 90));
  assert.equal(r.result.command.intent, "clarify");
  assert.equal(r.result.candidates.length, 2);
});

test("hard guards stand whatever the AI says", () => {
  const r = run("महेश को 2000000 उधार", ai("add_credit", "महेश", 200));
  assert.equal(r.result.command.intent, "error");
});

test("negation and conditions are not saved", () => {
  for (const text of [
    "महेश को 500 उधार मत लिखना",
    "agar महेश aaye to 300 udhaar",
    "महेश को क्या दूँ दस या बीस",
    "महेश को पाँच सौ का नोट खुल्ला चाहिए",
  ]) {
    const r = run(text);
    assert.equal(r.result.command.intent, "error", text);
    assert.equal(r.result.hint, "negated", text);
  }
  assert.equal(run("महेश को 80 नहीं नहीं 90 रुपये उधार").result.command.amount, 90, "a correction is not a refusal");
});

test("no key: missing pieces become questions; chatter does not", () => {
  const dir = run("महेश का 100 रुपया");
  assert.equal(dir.kind, "ask");
  assert.equal(dir.draft.customerId, "m");
  assert.equal(dir.draft.amount, 100);
  assert.equal(run("500 रुपये उधार").draft.direction, "credit");
  assert.equal(run("आज बहुत गर्मी है").result.command.intent, "error");
  assert.equal(run("महेश को सौ दो सौ कुछ दे देना").kind, "ask", "a vague amount is asked");
});

test("a misheard decimal like 1.500 is questioned, never saved", () => {
  const noKey = run("महेश को 1.500 का सामान उधार");
  assert.equal(noKey.kind, "ask");
  assert.equal(noKey.draft.amount, null, "the app asks for the amount");
  const withAi = run("महेश को 1.500 का सामान उधार", ai("add_credit", "महेश", 150));
  assert.ok(withAi.kind === "ask" || withAi.confirm, "never saved without a tap");
});

test("direction words shopkeepers use", () => {
  const intent = (text) => run(text).result?.command.intent;
  assert.equal(intent("महेश का ₹50 घटा दो"), "record_payment");
  assert.equal(intent("महेश के खाते में 400 चढ़ा दो"), "add_credit");
  assert.equal(intent("महेश 90 रुपये का दूध ले गया"), "add_credit");
  assert.equal(intent("महेश से 500 रुपए ले लिए"), "record_payment");
  assert.equal(run("महेश ने 500 लिए").kind, "ask", "'ne ... liye' is not a payment");
  assert.equal(intent("महेश का 40 कम कर दो"), "record_payment");
});

test("short spoken answers fill the draft; a new entry does not", () => {
  const { draft } = run("महेश का 100 रुपया");
  const filled = answerDraft(draft, "पैसे मिले", roster);
  assert.equal(filled.direction, "payment");
  assert.equal(draftComplete(filled), true);
  assert.equal(answerDraft(draft, "उधार", roster).direction, "credit");
  assert.equal(answerDraft(draft, "Ramesh mistri ko 200 udhaar", roster), null);
  assert.equal(answerDraft(draft, "आज का हिसाब बताओ ज़रा मुझे अभी", roster), null);
  const amount = answerDraft({ ...draft, amount: null }, "dedh sau", roster);
  assert.equal(amount.amount, 150);
});

test("a question about the books never answers an open entry", () => {
  const { draft } = run("महेश का 100 रुपया");
  const noOne = { ...draft, customerId: "", customerName: "", newName: "Suresh" };
  for (const question of ["Ramesh ka kitna baaki", "Ramesh ko reminder bhej do", "आज का हिसाब", "कुल कितना बाकी है"]) {
    assert.equal(answerDraft(noOne, question, roster), null, question);
  }
});

test("pronouns and filler never become a customer; the app asks who", () => {
  const nameless = [
    "अभी ₹50 मैं इसमें से घटा दो", "इसमें से 50 कम कर दो", "isme se 50 kam kar do", "इनका 200 जमा",
    "वो वाले का 100 उधार", "अब इसमें 30 और जोड़ दो", "यहाँ से 20 घटाओ", "चलो फिर 50 उधार",
    "एक काम करो 60 चढ़ा दो", "अच्छा ठीक है 70 जमा कर लो", "please add 90 udhaar",
    "सुनो जरा 25 रुपए लिख लेना", "उसको 50 दे दो", "मेरे को 100 लिख दो",
  ];
  for (const text of nameless) {
    const d = run(text);
    assert.equal(d.kind, "ask", text);
    assert.equal(d.draft.newName, "", `${text} -> ${d.draft.newName}`);
    assert.equal(d.draft.customerId, null, text);
  }
  const shot = run("अभी ₹50 मैं इसमें से घटा दो").draft;
  assert.equal(shot.amount, 50);
  assert.equal(shot.direction, "payment");
});

test("real new names are still found", () => {
  const name = (text) => run(text).result.command.customer_name;
  assert.equal(name("गोपाल को 100 उधार"), "गोपाल");
  assert.equal(name("अरे भाई गोपाल को 100 उधार"), "गोपाल");
  assert.equal(name("छोटू के खाते में 80 चढ़ा दो"), "छोटू");
  assert.equal(name("Mohan ko 200 udhaar"), "Mohan");
  assert.equal(name("500 गोपाल को"), "गोपाल");
});
