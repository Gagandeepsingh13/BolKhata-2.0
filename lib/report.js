/**
 * Periods, sorting and the text of shareable reports. Pure functions: the app
 * only opens WhatsApp or Telegram with the text filled in; the shopkeeper
 * presses Send.
 */

import { dayKey, formatRupees } from "./format.js";
import { t, tf } from "./i18n.js";

export const PERIODS = ["today", "week", "month", "all"];
export const TXN_SORTS = ["new", "old", "big"];
export const CUSTOMER_SORTS = ["due", "recent", "name", "most"];
/** Keeps a message short enough to open reliably from a link. */
export const MAX_LINES = 40;

const startOfDay = (ts) => new Date(ts).setHours(0, 0, 0, 0);

export function inPeriod(ts, period, now = Date.now()) {
  if (period === "all") return true;
  if (period === "today") return dayKey(ts) === dayKey(now);
  if (period === "week") {
    const from = new Date(startOfDay(now));
    from.setDate(from.getDate() - 6); // today and the six days before
    return ts >= from.getTime() && ts < startOfDay(now) + 86400000;
  }
  if (period === "month") return dayKey(ts).slice(0, 7) === dayKey(now).slice(0, 7);
  return false;
}

export function periodTxns(txns, period, sort = "new", now = Date.now()) {
  const order = {
    new: (a, b) => b.at - a.at,
    old: (a, b) => a.at - b.at,
    big: (a, b) => b.amount - a.amount || b.at - a.at,
  };
  return txns.filter((txn) => inPeriod(txn.at, period, now)).sort(order[sort] || order.new);
}

export function totals(txns) {
  let udhaar = 0;
  let jama = 0;
  for (const txn of txns) {
    if (txn.kind === "credit") udhaar += txn.amount;
    else jama += txn.amount;
  }
  return { udhaar, jama, net: udhaar - jama };
}

/** Consecutive entries of the same day, keeping the given order. */
export function groupByDay(txns) {
  const groups = [];
  for (const txn of txns) {
    const day = dayKey(txn.at);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.txns.push(txn);
    else groups.push({ day, at: txn.at, txns: [txn] });
  }
  return groups;
}

export function sortCustomers(customers, txns, sort = "due") {
  const count = new Map();
  for (const txn of txns) count.set(txn.customerId, (count.get(txn.customerId) || 0) + 1);
  const byName = (a, b) => a.name.localeCompare(b.name, ["hi", "en"], { sensitivity: "base" });
  const list = customers.slice();
  if (sort === "recent") return list.sort((a, b) => (b.lastActivityAt || 0) - (a.lastActivityAt || 0) || byName(a, b));
  if (sort === "name") return list.sort(byName);
  if (sort === "most") return list.sort((a, b) => (count.get(b.id) || 0) - (count.get(a.id) || 0) || byName(a, b));
  const group = (c) => (c.balance > 0 ? 0 : c.balance === 0 ? 1 : 2);
  return list.sort((a, b) => group(a) - group(b) || b.balance - a.balance || byName(a, b));
}

const code = (lang) => (lang === "en" ? "en" : "hi");
const shortDate = (ts, lang) =>
  new Date(ts).toLocaleDateString(lang === "en" ? "en-IN" : "hi-IN", { day: "numeric", month: "short" });

function pendingTotal(customers) {
  return customers.reduce((sum, c) => sum + Math.max(0, c.balance), 0);
}

function txnLine(txn, name, lang) {
  const kind = t(txn.kind === "credit" ? "app.credit" : "app.payment", lang);
  const items = txn.items?.length ? ` (${txn.items.join(", ")})` : "";
  const who = name ? `${name}: ` : "";
  return `${shortDate(txn.at, lang)} — ${who}${kind} ${formatRupees(txn.amount)}${items}`;
}

function capped(lines, lang) {
  if (lines.length <= MAX_LINES) return lines;
  return [...lines.slice(0, MAX_LINES), tf("rep.more", { n: lines.length - MAX_LINES }, lang)];
}

export function reportText({ period, customers, txns, lang = "hi", now = Date.now() }) {
  const L = code(lang);
  const list = periodTxns(txns, period, "old", now);
  const sum = totals(list);
  const names = new Map(customers.map((c) => [c.id, c.name]));
  const lines = [
    `*${t("rep.heading", L)}* — ${t(`rep.${period}`, L)} (${shortDate(now, L)})`,
    "",
    `${t("app.credit", L)}: ${formatRupees(sum.udhaar)}`,
    `${t("app.payment", L)}: ${formatRupees(sum.jama)}`,
    `${t("rep.net", L)}: ${sum.net < 0 ? "−" : ""}${formatRupees(Math.abs(sum.net))}`,
    `${t("app.total", L)}: ${formatRupees(pendingTotal(customers))}`,
    "",
    ...(list.length ? capped(list.map((txn) => txnLine(txn, names.get(txn.customerId), L)), L) : [t("rep.none", L)]),
  ];
  return lines.join("\n");
}

export function duesText({ customers, lang = "hi", now = Date.now() }) {
  const L = code(lang);
  const owing = sortCustomers(customers, [], "due").filter((c) => c.balance > 0);
  const lines = owing.map((c, i) => `${i + 1}. ${c.name}${c.note ? ` (${c.note})` : ""} — ${formatRupees(c.balance)}`);
  return [
    `*${t("rep.dues", L)}* — ${shortDate(now, L)}`,
    "",
    ...(lines.length ? capped(lines, L) : [t("bal.sentenceZero", L)]),
    "",
    `${t("app.total", L)}: ${formatRupees(pendingTotal(customers))}`,
  ].join("\n");
}

export function statementText({ customer, txns, lang = "hi" }) {
  const L = code(lang);
  const mine = txns.filter((txn) => txn.customerId === customer.id).sort((a, b) => a.at - b.at);
  const balance = customer.balance;
  const key = balance > 0 ? "bal.sentenceDue" : balance < 0 ? "bal.sentenceAdvance" : "bal.sentenceZero";
  return [
    `*${customer.name}* — ${t("cust.history", L)}`,
    "",
    // The newest entries matter most when the list is long.
    ...capped(mine.slice().reverse().map((txn) => txnLine(txn, "", L)), L),
    "",
    tf(key, { amount: formatRupees(Math.abs(balance)) }, L),
    "— Bol Khata",
  ].join("\n");
}

/** phone: canonical "91…" or empty to let the user pick a chat. */
export function whatsappLink(text, phone = "") {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export function telegramLink(text, url = "") {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}
