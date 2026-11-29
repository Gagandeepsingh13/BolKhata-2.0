/**
 * Pure HTML builders. Every dynamic value is escaped here; the app never
 * inserts a transcript, name or note as raw HTML. No inline style attributes:
 * the production Content-Security-Policy forbids them.
 *
 * In Hindi every label carries English underneath, so `t` and `tf` here
 * return HTML (already escaped); `plain` returns text.
 */

import { t as plain, label, bilingual } from "../lib/i18n.js";
import { formatNumber, formatRupees, formatTime, escapeHtml as esc } from "../lib/format.js";
import { PERIODS, TXN_SORTS, CUSTOMER_SORTS, periodTxns, groupByDay, totals } from "../lib/report.js";
import { icon } from "./icons.js";

const t = (key, lang) => label(key, {}, lang);
const tf = (key, vars, lang) => label(key, vars, lang);
const locale = (lang) => (lang === "en" ? "en-IN" : "hi-IN");

/** Rupee figure with a smaller symbol. textContent stays "₹1,500". */
export function money(value) {
  return `<small>₹</small>${formatNumber(Math.abs(value))}`;
}

function tone(balance) {
  if (balance > 0) return "red";
  if (balance < 0) return "green";
  return "zero";
}

function balanceLabel(balance, lang) {
  if (balance > 0) return t("bal.due", lang);
  if (balance < 0) return t("bal.advance", lang);
  return t("bal.settled", lang);
}

/** The balance as a sentence — an advance is never "baaki". */
export function balanceSentence(balance, lang) {
  if (balance === 0) return t("bal.sentenceZero", lang);
  const key = balance > 0 ? "bal.sentenceDue" : "bal.sentenceAdvance";
  return tf(key, { amount: formatRupees(Math.abs(balance)) }, lang);
}

/** Plain text in one language: "आज" or "Today". */
export function relativeDay(ts, lang, now = Date.now()) {
  if (!ts) return "";
  const midnight = (value) => new Date(value).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(ts)) / 86400000);
  if (days <= 0) return plain("time.today", lang);
  if (days === 1) return plain("time.yesterday", lang);
  if (days < 7) return plain("time.days", lang).replace("{n}", days);
  return new Date(ts).toLocaleDateString(locale(lang), { day: "numeric", month: "short" });
}

const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("hi", { granularity: "grapheme" }) : null;

/** First letter as a reader sees it ("सु", not a bare consonant). */
export function initial(name) {
  const text = String(name || "?").trim();
  const first = segmenter ? segmenter.segment(text)[Symbol.iterator]().next().value?.segment : Array.from(text)[0];
  return (first || "?").toUpperCase();
}

const chipRow = (attribute, values, selected, key, lang) =>
  values
    .map(
      (value) =>
        `<button type="button" class="filter ${value === selected ? "on" : ""}" ${attribute}="${value}" aria-pressed="${value === selected}">${t(key(value), lang)}</button>`
    )
    .join("");

export function sortChipsHtml(state) {
  return chipRow("data-sort", CUSTOMER_SORTS, state.sort, (value) => `sort.${value}`, state.lang);
}

function customerRow(customer, lastTxn, lang) {
  const last = lastTxn
    ? lastTxn.items?.length
      ? lastTxn.items.join(", ")
      : plain(lastTxn.kind === "credit" ? "app.credit" : "app.payment", lang)
    : "";
  const sub = [customer.note, relativeDay(customer.lastActivityAt, lang), last].filter(Boolean).join(" · ");
  return `
    <li class="customer">
      <button class="row row--button" type="button" data-action="open-customer" data-id="${esc(customer.id)}">
        <span class="av" aria-hidden="true">${esc(initial(customer.name))}</span>
        <span class="row-main"><b class="customer-name">${esc(customer.name)}</b><span>${esc(sub || plain("app.noTxn", lang))}</span></span>
        <span class="amt ${tone(customer.balance)}">${formatRupees(Math.abs(customer.balance))}<span>${balanceLabel(customer.balance, lang)}</span></span>
      </button>
    </li>`;
}

export function customerListHtml(state) {
  const query = state.filter.trim().toLowerCase();
  const list = query
    ? state.customers.filter(
        (customer) =>
          customer.name.toLowerCase().includes(query) || (customer.note || "").toLowerCase().includes(query)
      )
    : state.customers;
  if (!list.length) return { html: "", empty: true, noMatch: Boolean(query) };

  const latest = new Map();
  for (const txn of state.txns) if (!latest.has(txn.customerId)) latest.set(txn.customerId, txn); // newest first
  return {
    html: list.map((customer) => customerRow(customer, latest.get(customer.id), state.lang)).join(""),
    empty: false,
    noMatch: false,
  };
}

/* ---------------- reports and customer screens ---------------- */

/** titleHtml must already be escaped. */
function entryRow(txn, titleHtml, sub, extra = "") {
  const credit = txn.kind === "credit";
  return `
    <li class="row entry">
      <span class="badge ${credit ? "red" : "green"}">${icon(credit ? "udhaar" : "jama")}</span>
      <span class="row-main"><b>${titleHtml}</b><span>${esc(sub)}</span></span>
      <span class="amt ${credit ? "red" : "green"}">${formatRupees(txn.amount)}</span>
      ${extra}
    </li>`;
}

const actionButton = (action, text, iconName, cls = "btn--soft", extra = "") =>
  `<button class="btn ${cls}" type="button" data-action="${action}" ${extra}>${iconName ? icon(iconName) : ""}${text}</button>`;

export function reportsHtml(state, now = Date.now()) {
  const lang = state.lang;
  const { period, order } = state.report;
  const names = new Map(state.customers.map((c) => [c.id, c.name]));
  const entries = periodTxns(state.txns, period, order, now);
  const sum = totals(entries);
  const time = (txn) => [formatTime(txn.at), (txn.items || []).join(", ")].filter(Boolean).join(" · ");
  const rows = (list) => list.map((txn) => entryRow(txn, esc(names.get(txn.customerId) || ""), time(txn))).join("");

  // "Largest" is a flat list; date orders are grouped under day headings.
  const body = !entries.length
    ? `<p class="hint">${t("rep.none", lang)}</p>`
    : order === "big"
      ? `<ul class="list">${rows(entries)}</ul>`
      : groupByDay(entries)
          .map((group) => {
            const day = new Date(group.at).toLocaleDateString(locale(lang), { weekday: "short", day: "numeric", month: "long" });
            return `<h3 class="day">${esc(day)}</h3><ul class="list">${rows(group.txns)}</ul>`;
          })
          .join("");

  return `
    <div class="filters" role="group">${chipRow("data-period", PERIODS, period, (value) => `rep.${value}`, lang)}</div>
    <div class="hero">
      <span class="hero-label">${t("rep.net", lang)}</span>
      <span class="hero-money" id="reportNet">${sum.net < 0 ? "−" : ""}${money(sum.net)}</span>
      <span class="hero-chips"><span>${t("app.credit", lang)} ${formatRupees(sum.udhaar)}</span><span>${t("app.payment", lang)} ${formatRupees(sum.jama)}</span></span>
    </div>
    <div class="duo">
      ${actionButton("send-report", t("rep.send", lang), "yaad", "btn--main")}
      ${actionButton("send-dues", t("rep.dues", lang), "wallet")}
    </div>
    ${actionButton("speak-report", t("app.hear", lang), "suno")}
    <div class="sec-row"><h2 class="sec">${t("rep.entries", lang)} · ${entries.length}</h2></div>
    <div class="filters filters--small" role="group">${chipRow("data-order", TXN_SORTS, order, (value) => `rep.${value}`, lang)}</div>
    ${body}`;
}

export function customerScreenHtml(state, customer) {
  const lang = state.lang;
  const txns = state.txns.filter((txn) => txn.customerId === customer.id);
  const undoId = state.undo?.txnId;
  const when = customer.lastActivityAt;
  return `
    <div class="hero">
      <span class="hero-label">${balanceLabel(customer.balance, lang)}</span>
      <span class="hero-money" id="customerBalance">${money(customer.balance)}</span>
      <span class="hero-chips">
        <span>${tf(txns.length === 1 ? "cust.entry" : "cust.entries", { n: txns.length }, lang)}</span>
        ${when ? `<span>${tf("cust.last", { when: (code) => relativeDay(when, code) }, lang)}</span>` : ""}
      </span>
    </div>
    <div class="duo">
      ${actionButton("remind", t("app.reminder", lang), "yaad", "btn--soft", `data-id="${esc(customer.id)}"`)}
      ${actionButton("speak-balance", t("app.hear", lang), "suno", "btn--soft", `data-id="${esc(customer.id)}"`)}
    </div>
    ${txns.length ? actionButton("send-statement", t("rep.statement", lang), "report", "btn--soft", `data-id="${esc(customer.id)}"`) : ""}
    <h2 class="sec">${t("cust.history", lang)}</h2>
    ${
      txns.length
        ? `<ul class="list">${txns
            .map((txn) =>
              entryRow(
                txn,
                t(txn.kind === "credit" ? "app.credit" : "app.payment", lang),
                [formatTime(txn.at), (txn.items || []).join(", ")].filter(Boolean).join(" · "),
                txn.id === undoId
                  ? `<button class="btn btn--mini" type="button" data-action="undo">${icon("undo")}${t("app.undo", lang)}</button>`
                  : ""
              )
            )
            .join("")}</ul>`
        : `<p class="hint">${t("app.noTxn", lang)}</p>`
    }`;
}

/* ---------------- sheets ---------------- */

function card(kind, inner) {
  return `<div class="card card--${kind}"><span class="grab" aria-hidden="true"></span>${inner}</div>`;
}

const kicker = (text) => `<p class="card-kicker">${text}</p>`;
const heard = (view, lang) => {
  const word = lang === "en" ? plain("app.heard", "en") : `${plain("app.heard", "hi")} (${plain("app.heard", "en")})`;
  return view.heard ? `<p class="card-heard">${esc(word)}: “${esc(view.heard)}”</p>` : "";
};
const items = (view, lang) =>
  view.items?.length
    ? `<p class="card-body card-items"><span>${t("app.items", lang)}</span><b>${view.items.map(esc).join(", ")}</b></p>`
    : "";
const button = (action, text, { cls = "", iconName = "", extra = "" } = {}) =>
  `<button class="btn ${cls}" type="button" data-action="${action}" ${extra}>${iconName ? icon(iconName) : ""}${text}</button>`;
const factBox = (title, valueHtml, iconName = "wallet") =>
  `<div class="fact"><div><span>${title}</span><b>${valueHtml}</b></div>${icon(iconName)}</div>`;
/** In Automatic mode an open question can be answered by voice. */
const voiceHint = (view, lang) =>
  view.voiceHint ? `<p class="hint hint--mic">${icon("mic")}${t("voice.answerHint", lang)}</p>` : "";

function candidateButtons(list, action, lang) {
  return list
    .map(
      (c) => `<button class="candidate" type="button" data-action="${action}" data-id="${esc(c.id)}">
        <span class="av" aria-hidden="true">${esc(initial(c.name))}</span>
        <span class="candidate-name">${esc(c.name)}${c.note ? ` · ${esc(c.note)}` : ""}</span>
        <span class="candidate-meta ${tone(c.balance)}">${formatRupees(Math.abs(c.balance))} ${balanceLabel(c.balance, lang)}</span>
      </button>`
    )
    .join("");
}

function confirmView(view, lang) {
  const credit = view.kind === "credit";
  const kind = (code) => plain(credit ? "app.credit" : "app.payment", code);
  return card(
    "confirm",
    `<span class="seal ${credit ? "red" : "green"}">${icon("done")}</span>
     ${kicker(tf("sheet.saved", { kind }, lang))}
     <p class="card-amount ${credit ? "red" : "green"}">${money(view.amount)}</p>
     <h3 class="card-title">${esc(view.name)}</h3>
     ${factBox(t("sheet.now", lang), balanceSentence(view.balance, lang))}
     ${items(view, lang)}
     ${heard(view, lang)}
     <div class="actions">
       ${button("undo", t("app.undo", lang), { iconName: "undo" })}
       ${button("hear", t("app.hear", lang), { cls: "btn--main", iconName: "suno" })}
     </div>
     ${button("dismiss", t("app.dismiss", lang))}`
  );
}

function heldView(view, lang) {
  const credit = view.kind === "credit";
  const kind = t(credit ? "app.credit" : "app.payment", lang);
  const overpay = view.reason === "overpay";
  const titleKey = { ai: "held.ai", large: "held.large", answer: "held.answer", overpay: "held.check" }[view.reason] || "held.answer";
  const heading = !overpay
    ? esc(view.name)
    : view.before > 0
      ? tf("held.moreThanDue", { name: view.name, amount: formatRupees(view.before) }, lang)
      : tf("held.nothingDue", { name: view.name }, lang);
  return card(
    "clarify",
    `<span class="seal accent">${icon(view.reason === "ai" ? "ai" : view.reason === "answer" ? "done" : "alert")}</span>
     ${kicker(t(titleKey, lang))}
     <h3 class="card-title">${heading}</h3>
     <p class="card-amount ${credit ? "red" : "green"}">${money(view.amount)}</p>
     <div class="card-kind">${kind}${overpay ? ` · ${esc(view.name)}` : ""}</div>
     <div class="fact fact--pair">
       <div><span>${t("sheet.before", lang)}</span><b>${balanceSentence(view.before, lang)}</b></div>
       ${icon("next")}
       <div><span>${t("sheet.after", lang)}</span><b>${balanceSentence(view.after, lang)}</b></div>
     </div>
     ${items(view, lang)}
     ${heard(view, lang)}
     ${voiceHint(view, lang)}
     ${button("confirm-held", t("app.confirm", lang), { cls: "btn--main", iconName: "done" })}
     ${button("cancel-held", t("app.cancel", lang))}`
  );
}

function askView(view, lang) {
  const { draft, customers } = view;
  const chips = [];
  const who = draft.customerName ? esc(draft.customerName) : draft.newName ? tf("ask.newName", { name: draft.newName }, lang) : "";
  // Tapping the name lets the shopkeeper correct a misheard one.
  if (who) chips.push(`<button class="chip ask-chip" type="button" data-action="ask-change-customer">${who}${icon("edit")}</button>`);
  if (draft.amount) chips.push(`<span class="chip ask-chip">${formatRupees(draft.amount)}</span>`);
  if (draft.direction) chips.push(`<span class="chip ask-chip">${t(draft.direction === "credit" ? "app.credit" : "app.payment", lang)}</span>`);

  // One question at a time: who, then how much, then which way.
  let question;
  if (!draft.customerId && !draft.newName) {
    question = `<h3 class="card-question">${t("ask.who", lang)}</h3>
      <div class="candidates">${candidateButtons(customers, "ask-customer", lang)}</div>
      <form class="ask-form" data-form="ask-name">
        <input class="field" name="value" type="text" maxlength="40" autocomplete="off" aria-label="${esc(plain("ask.who", lang))}" />
        <button class="btn btn--main" type="submit">${t("ask.ok", lang)}</button>
      </form>`;
  } else if (!draft.amount) {
    const options = (draft.amountOptions || [])
      .map((n) => button("ask-amount", formatRupees(n), { cls: "btn--main", extra: `data-value="${Number(n)}"` }))
      .join("");
    question = `<h3 class="card-question">${t(options ? "ask.which" : "ask.amount", lang)}</h3>
      ${options ? `<div class="actions">${options}</div>` : ""}
      <form class="ask-form" data-form="ask-amount">
        <input class="field" name="value" type="number" inputmode="numeric" min="1" max="1000000" step="1" aria-label="${esc(plain("ask.amount", lang))}" />
        <button class="btn btn--main" type="submit">${t("ask.ok", lang)}</button>
      </form>`;
  } else {
    const choice = (value, cls, iconName, name, sub) =>
      `<button class="choice ${cls}" type="button" data-action="ask-direction" data-value="${value}">
         <span class="choice-icon">${icon(iconName)}</span>${name}<small>${sub}</small></button>`;
    question = `<h3 class="card-question">${t("ask.direction", lang)}</h3>
      <div class="actions">
        ${choice("credit", "red", "udhaar", t("ask.credit", lang), t("ask.creditSub", lang))}
        ${choice("payment", "green", "jama", t("ask.payment", lang), t("ask.paymentSub", lang))}
      </div>`;
  }

  return card(
    "clarify",
    `${kicker(t("ask.title", lang))}
     <div class="chips">${chips.join("")}</div>
     ${heard(view, lang)}
     ${question}
     ${voiceHint(view, lang) || `<p class="hint hint--mic">${icon("mic")}${t("ask.sayIt", lang)}</p>`}
     ${button("dismiss", t("app.cancel", lang))}`
  );
}

function clarifyView(view, lang) {
  const list = view.candidates || [];
  return card(
    "clarify",
    `${kicker(t(view.isNew ? "app.newCustomer" : "app.unknownCustomer", lang))}
     ${view.name ? `<h3 class="card-title">${esc(view.name)}</h3>` : ""}
     ${
       view.amount != null
         ? `<p class="card-amount ${view.kind === "payment" ? "green" : "red"}">${money(view.amount)}</p>
            ${view.kind ? `<div class="card-kind">${t(view.kind === "credit" ? "app.credit" : "app.payment", lang)}</div>` : ""}`
         : ""
     }
     ${heard(view, lang)}
     ${voiceHint(view, lang)}
     ${view.isNew && view.name ? button("create", `${t("app.createCustomer", lang)} “${esc(view.name)}”`, { cls: "btn--main" }) : ""}
     ${view.isNew && list.length ? `<p class="card-body"><strong>${t("ask.orExisting", lang)}</strong></p>` : ""}
     <div class="candidates">${candidateButtons(list, "choose", lang)}</div>
     ${button("dismiss", t("app.dismiss", lang))}`
  );
}

function balanceView(view, lang) {
  return card(
    "confirm",
    `<span class="seal accent">${icon("wallet")}</span>
     ${kicker(t("app.balance", lang))}
     <p class="card-amount ${tone(view.balance)}">${money(view.balance)}</p>
     <h3 class="card-title">${esc(view.name)}${view.note ? ` · ${esc(view.note)}` : ""}</h3>
     <p class="card-body">${balanceSentence(view.balance, lang)}</p>
     ${view.extraKey ? `<p class="card-body">${t(view.extraKey, lang)}</p>` : ""}
     <div class="actions">
       ${button("open-customer", t("app.openAccount", lang), { iconName: "khata", extra: `data-id="${esc(view.id)}"` })}
       ${button("hear", t("app.hear", lang), { cls: "btn--main", iconName: "suno" })}
     </div>
     ${button("dismiss", t("app.dismiss", lang))}`
  );
}

function summaryView(view, lang) {
  const cell = (cls, title, value) => `<div class="summary-cell ${cls}"><dt>${title}</dt><dd>${formatRupees(value)}</dd></div>`;
  return card(
    "confirm",
    `<span class="seal accent">${icon("aaj")}</span>
     ${kicker(t("app.summary", lang))}
     <p class="card-body">${bilingual(view.display.hi, view.display.en, lang)}</p>
     <dl class="summary-grid">
       ${cell("red", t("app.summaryUdhaar", lang), view.udhaar)}
       ${cell("green", t("app.summaryJama", lang), view.jama)}
       ${cell("", t("app.summaryNet", lang), view.net)}
     </dl>
     <div class="actions">
       ${button("open-today", t("app.openAccount", lang), { iconName: "report" })}
       ${button("hear", t("app.hear", lang), { cls: "btn--main", iconName: "suno" })}
     </div>
     ${button("dismiss", t("app.dismiss", lang))}`
  );
}

/** A ready-written message: reminder, report, dues list or statement. */
function shareView(view, lang) {
  return card(
    "clarify",
    `<span class="seal accent">${icon("yaad")}</span>
     ${kicker(t(view.titleKey, lang))}
     ${view.name ? `<h3 class="card-title">${esc(view.name)}</h3>` : ""}
     <p class="message">${esc(view.message)}</p>
     <a class="btn btn--main" data-share="whatsapp" href="${esc(view.whatsapp)}" target="_blank" rel="noopener noreferrer">${icon("yaad")}${t("app.whatsapp", lang)}</a>
     <a class="btn btn--soft" data-share="telegram" href="${esc(view.telegram)}" target="_blank" rel="noopener noreferrer">${icon("yaad")}${t("app.telegram", lang)}</a>
     ${button("copy-message", t("app.copy", lang))}
     <p class="hint">${t("share.help", lang)}</p>
     ${button("dismiss", t("app.dismiss", lang))}`
  );
}

function errorView(view, lang) {
  const body = view.hint
    ? bilingual(view.hint.hi, view.hint.en, lang)
    : tf(view.bodyKey, view.bodyVars || {}, lang);
  return card(
    "error",
    `<span class="seal warn">${icon("alert")}</span>
     <h3 class="card-title">${t(view.titleKey, lang)}</h3>
     <p class="card-body">${body}</p>
     ${heard(view, lang)}
     <div class="actions">
       ${button("type", t("app.typeInstead", lang), { iconName: "likho" })}
       ${button("retry", t("app.retry", lang), { cls: "btn--main", iconName: "mic" })}
     </div>
     ${button("dismiss", t("app.dismiss", lang))}`
  );
}

function infoView(view, lang) {
  return card(
    "confirm",
    `<span class="seal accent">${icon("undo")}</span>
     <h3 class="card-title">${t(view.titleKey, lang)}</h3>
     ${button("dismiss", t("app.dismiss", lang))}`
  );
}

const VIEWS = {
  confirm: confirmView,
  held: heldView,
  clarify: clarifyView,
  ask: askView,
  balance: balanceView,
  summary: summaryView,
  share: shareView,
  error: errorView,
  info: infoView,
};

export function sheetHtml(view, lang) {
  return view && VIEWS[view.type] ? VIEWS[view.type](view, lang) : "";
}
