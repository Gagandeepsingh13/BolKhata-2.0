import test from "node:test";
import assert from "node:assert/strict";

import {
  inPeriod,
  periodTxns,
  totals,
  groupByDay,
  sortCustomers,
  reportText,
  duesText,
  statementText,
  whatsappLink,
  telegramLink,
  MAX_LINES,
} from "../../lib/report.js";
import { yesNo, reportRequest } from "../../lib/intent/answers.js";
import { resolveTurn } from "../../lib/intent/resolve.js";

const NOW = new Date(2026, 10, 18, 15, 0).getTime(); // 18 Nov 2026
const at = (month, day, hour = 10) => new Date(2026, month, day, hour).getTime();
const customers = [
  { id: "m", name: "महेश", balance: 700, lastActivityAt: at(10, 18) },
  { id: "s", name: "Sita", balance: 900, lastActivityAt: at(10, 2) },
  { id: "a", name: "Amit", balance: -50, lastActivityAt: at(10, 15) },
];
const txns = [
  { id: "1", customerId: "m", kind: "credit", amount: 700, items: ["चीनी"], at: at(10, 18) },
  { id: "2", customerId: "a", kind: "payment", amount: 50, items: [], at: at(10, 15) },
  { id: "3", customerId: "s", kind: "credit", amount: 900, items: [], at: at(10, 2) },
  { id: "4", customerId: "m", kind: "payment", amount: 100, items: [], at: at(9, 30) },
];

test("periods: today, the last seven days, this month, all", () => {
  const ids = (period) => periodTxns(txns, period, "new", NOW).map((t) => t.id);
  assert.deepEqual(ids("today"), ["1"]);
  assert.deepEqual(ids("week"), ["1", "2"]);
  assert.deepEqual(ids("month"), ["1", "2", "3"]);
  assert.deepEqual(ids("all"), ["1", "2", "3", "4"]);
  assert.equal(inPeriod(at(10, 12, 0), "week", NOW), true, "six days back is included");
  assert.equal(inPeriod(at(10, 11, 23), "week", NOW), false);
});

test("entry order, day groups and totals", () => {
  assert.deepEqual(periodTxns(txns, "all", "old", NOW).map((t) => t.id), ["4", "3", "2", "1"]);
  assert.deepEqual(periodTxns(txns, "all", "big", NOW).map((t) => t.id), ["3", "1", "4", "2"]);
  assert.equal(groupByDay(periodTxns(txns, "all", "new", NOW)).length, 4);
  assert.deepEqual(totals(txns), { udhaar: 1600, jama: 150, net: 1450 });
});

test("customers sort by dues, recency, name and number of entries", () => {
  const ids = (sort) => sortCustomers(customers, txns, sort).map((c) => c.id);
  assert.deepEqual(ids("due"), ["s", "m", "a"]);
  assert.deepEqual(ids("recent"), ["m", "a", "s"]);
  assert.deepEqual(ids("most"), ["m", "a", "s"]);
  assert.equal(ids("name").length, 3);
});

test("report, dues and statement messages", () => {
  const report = reportText({ period: "month", customers, txns, lang: "en", now: NOW });
  assert.match(report, /Credit: ₹1,600/);
  assert.match(report, /Received: ₹50/);
  assert.match(report, /Total to collect: ₹1,600/);
  assert.match(report, /महेश: Credit ₹700 \(चीनी\)/);
  assert.doesNotMatch(report, /₹100 /, "last month is not in this month's report");

  const dues = duesText({ customers, lang: "hi", now: NOW });
  assert.match(dues, /1\. Sita — ₹900/);
  assert.doesNotMatch(dues, /Amit/, "an advance is not a due");

  const statement = statementText({ customer: customers[0], txns, lang: "en" });
  assert.match(statement, /₹700 still to collect/);
  assert.equal(statement.split("\n").filter((l) => l.includes("₹100")).length, 1);
});

test("long reports are capped", () => {
  const many = Array.from({ length: 100 }, (_, i) => ({ id: String(i), customerId: "m", kind: "credit", amount: 1, items: [], at: NOW }));
  const report = reportText({ period: "all", customers, txns: many, lang: "en", now: NOW });
  assert.match(report, /…and 60 more/);
  assert.ok(report.split("\n").length < MAX_LINES + 12);
});

test("share links encode the message", () => {
  assert.equal(whatsappLink("a & b", "919876543210"), "https://wa.me/919876543210?text=a%20%26%20b");
  assert.equal(whatsappLink("x"), "https://wa.me/?text=x");
  assert.match(telegramLink("नमस्ते", "https://example.org"), /^https:\/\/t\.me\/share\/url\?url=https%3A%2F%2Fexample\.org&text=%E0/);
});

test("spoken yes and no", () => {
  for (const text of ["haan", "हाँ", "yes", "theek hai", "सेव कर दो", "haan ji"]) assert.equal(yesNo(text), "yes", text);
  for (const text of ["nahi", "नहीं", "no", "cancel", "mat karo", "रहने दो"]) assert.equal(yesNo(text), "no", text);
  for (const text of ["कर दो", "महेश को 50 उधार", "udhaar", "haan par 90 likhna", ""]) assert.equal(yesNo(text), null, text);
});

test("report requests are recognised; entries and customer questions are not", () => {
  const roster = [{ id: "m", name: "महेश" }, { id: "s", name: "Sunil" }];
  const ask = (text) => reportRequest(text, roster);
  assert.deepEqual(ask("इस महीने का हिसाब"), { period: "month", share: false, dues: false });
  assert.deepEqual(ask("this week report"), { period: "week", share: false, dues: false });
  assert.deepEqual(ask("आज की रिपोर्ट व्हाट्सएप पर भेजो"), { period: "today", share: true, dues: false });
  assert.deepEqual(ask("send the monthly report on whatsapp"), { period: "month", share: true, dues: false });
  assert.deepEqual(ask("कुल कितना बाकी है"), { period: "all", share: false, dues: true });
  assert.deepEqual(ask("बाकी की लिस्ट भेजो"), { period: "all", share: true, dues: true });
  for (const text of ["महेश का हिसाब भेजो", "Sunil ko reminder bhej do", "महेश को 500 उधार", "आज का हिसाब", "गोपाल का कितना बाकी है", "hello"]) {
    assert.equal(ask(text), null, text);
  }
});

test("English words written in Hindi script are understood", () => {
  const roster = [{ id: "m", name: "महेश", balance: 100 }];
  assert.equal(resolveTurn("आज का टोटल कितना बैलेंस हुआ", roster).command.intent, "daily_summary");
  assert.equal(resolveTurn("आज की रिपोर्ट", roster).command.intent, "daily_summary");
  assert.equal(resolveTurn("महेश का बैलेंस कितना है", roster).command.intent, "check_balance");
  assert.deepEqual(resolveTurn("महेश को 50 उधार ऐड", roster).command.items, []);
});
