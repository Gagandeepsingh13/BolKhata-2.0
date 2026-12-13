import { openReportSharing } from "./report-sharing.js";
import { renderPremiumHome } from "./premium-ui.js";
import { renderBusinessAnalytics } from "./business-ui.js";
/**
 * App wiring: voice or typed input -> local resolver -> ledger -> replies.
 * Command understanding is local-only. Browser speech and external sharing
 * remain legacy capabilities pending the offline Android implementation.
 */
import { mountAuthGate } from "./auth-ui.js";
import { getSession } from "../lib/auth/session.js";
import {
  initState,
  state,
  roster,
  findCustomer,
  findCustomerById,
  totalPending,
  summaryToday,
  applyCommand,
  undoLast,
  createCustomer,
  reminderMessage,
  setLangPersisted,
  setSortPersisted,
  uuid,
} from "./state.js";
import { resolveTurn, matchCustomers, pickCustomer, HINTS } from "../lib/intent/resolve.js";
import { tokenize, parseAmount } from "../lib/intent/normalize.js";
import { makeCommand, TEMPLATES_EN } from "../lib/intent/replies.js";
import { validateCommand } from "../lib/intent/validate.js";
import { renderReply } from "../lib/speech/numerals.js";
import { phrase } from "../lib/speech/phrases.js";
import { t, tf, label, bilingual, setLang } from "../lib/i18n.js";
import { yesNo, reportRequest, isLookup } from "../lib/intent/answers.js";
import { reportText, duesText, statementText, periodTxns, totals, whatsappLink, telegramLink } from "../lib/report.js";
import { initVoices, speak, cancelSpeech } from "../lib/speech/speak.js";
import { formatRupees, formatToday, escapeHtml } from "../lib/format.js";
import { exportLedger, importLedger } from "../lib/db/repository.js";
import { understand, answerDraft, draftComplete, intentFor } from "../lib/intent/understand.js";
import { customerListHtml, sortChipsHtml, reportsHtml, customerScreenHtml, sheetHtml, money } from "./ui.js";
import { createVoiceController } from "./voice.js";
import { initSettingsUI, renderSettings, getSettings, settingsTitleKey, SETTINGS_PAGES } from "./settings-ui.js";
import { icon, mountIcons } from "./icons.js";
import { applyAppearance, watchSystemMode } from "./appearance.js";

/** Credits at or above this are held until the shopkeeper taps Confirm. */
export const HIGH_VALUE_CREDIT = 1000;

/** Sheets that hold a decision: tapping outside must not lose them. */
const DECISIONS = new Set(["held", "clarify", "ask"]);
const WIDE = "(min-width: 980px)";
/** In Automatic mode, how often one question listens by itself before waiting. */
const MAX_AUTO_LISTENS = 2;

const $ = (id) => document.getElementById(id);
const els = {
  back: $("back"),
  logo: $("logo"),
  pageTitle: $("pageTitle"),
  pageSub: $("pageSub"),
  barAction: $("barAction"),
  app: $("app"),
  notice: $("notice"),
  home: $("screen-home"),
  reports: $("screen-reports"),
  customer: $("screen-customer"),
  settings: $("screen-settings"),
  total: $("total"),
  totalLabel: $("totalLabel"),
  countChip: $("countChip"),
  owingChip: $("owingChip"),
  todayCredit: $("todayCredit"),
  todayPay: $("todayPay"),
  engine: $("engine"),
  deskTalk: $("deskTalk"),
  holdHint: $("holdHint"),
  search: $("search"),
  sorts: $("sorts"),
  customers: $("customers"),
  empty: $("empty"),
  emptyTitle: $("emptyTitle"),
  emptyBody: $("emptyBody"),
  veil: $("veil"),
  status: $("status"),
  typing: $("typing"),
  typeSlot: $("typeSlot"),
  typeChips: $("typeChips"),
  textform: $("textform"),
  text: $("text"),
  send: $("send"),
  listen: $("listen"),
  listenTitle: $("listenTitle"),
  listenHint: $("listenHint"),
  listenCancel: $("listenCancel"),
  interim: $("interim"),
  nav: $("nav"),
  micSlot: $("micSlot"),
  mic: $("mic"),
};

let view = null;
let route = { screen: "home", id: "" };
let typingOpen = false;
let lastSpoken = "";
let lastMessage = "";
let autoListens = 0;
let speechTurn = 0;
let voiceState = "idle"; // idle | listening | processing
let voiceMode = "hold";
let lastInput = { source: "text", text: "" };
let noKeyNoticeShown = false;
let micReady = false;

/* ---------------- voice ---------------- */

const voice = createVoiceController({
  getSettings,
  getLang: () => state.lang,
  getNames: () => state.customers.map((c) => c.name),
  onState: (next) => {
    voiceState = next;
    if (next === "listening") {
      cancelSpeech(); // listening starts mid-reply: stop talking over the shopkeeper
      micReady = false;
      els.interim.textContent = "";
    } else if (next === "idle" && !state.busy) {
      els.interim.textContent = "";
    }
    render();
  },
  onReady: () => {
    // Only now is the browser actually hearing: tell the shopkeeper to speak.
    micReady = true;
    render();
  },
  onInterim: (text) => {
    els.interim.textContent = `“${text}”`;
  },
  onLevel: (level) => {
    els.listen.style.setProperty("--level", level.toFixed(2));
  },
  onTranscript: (text, meta) => handleTranscript(text, { source: "voice", engine: meta.engine }),
  onError: handleVoiceError,
});

function handleVoiceError(code, meta = {}) {
  const note = (titleKey, bodyKey) => showNotice({ titleKey, bodyKey });
  // Silence while a question is open must not throw the question away.
  if (view && DECISIONS.has(view.type) && (code === "no-speech" || code === "too-early")) {
    maybeListen();
    return;
  }
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      note("app.denied", "app.deniedBody");
      break;
    case "audio-capture":
      note("app.noMic", "app.noMicBody");
      break;
    case "network":
      note("app.network", "app.networkBody");
      break;
    case "insecure":
      note("app.insecure", "app.insecureBody");
      break;
    case "unsupported":
      note("app.notSupported", "app.notSupportedBody");
      break;
    case "no-speech":
      setView(errorView("empty"));
      speakText(say("noSpeech"));
      break;
    case "too-early":
      // Released before the browser started listening: a usage hint, not a failure.
      setView({ type: "error", titleKey: "app.holdLongerTitle", bodyKey: "app.holdLonger" });
      break;
    case "mic-ready":
      note("app.micReadyTitle", "app.micReady");
      break;
    case "provider": {
      const vars = { provider: meta.provider?.label || meta.engine || "" };
      const bodyKey = `prov.${meta.code || "bad_response"}`;
      if (meta.code === "bad_key" || meta.code === "model") {
        showNotice({ titleKey: "app.notSaved", bodyKey, vars, settings: true });
      }
      setView({ type: "error", titleKey: "app.notSaved", bodyKey, bodyVars: vars });
      speakText(say("engineFailed"));
      break;
    }
    default:
      setView(errorView("resolver_error"));
  }
}

/* ---------------- routing ---------------- */

function parseRoute(hash = location.hash) {
  const [screen, id = ""] = hash.replace(/^#/, "").split("/");
  if (screen === "reports" || screen === "today") return { screen: "reports", id: "" };
  if (screen === "customer" && id) return { screen, id: decodeURIComponent(id) };
  if (screen === "settings") return { screen, id: SETTINGS_PAGES.includes(id) ? id : "root" };
  return { screen: "home", id: "" };
}

function navigate(hash) {
  if ((location.hash || "#home") === hash) onRoute();
  else location.hash = hash;
}

function onRoute() {
  route = parseRoute();
  typingOpen = false;
  if (view && DECISIONS.has(view.type)) abandonDecision();
  view = null;
  if (route.screen === "settings") renderSettings(route.id);
  window.scrollTo(0, 0);
  render();
}

/** Leaving the screen closes an open question. Nothing is saved, and the app says so. */
function abandonDecision() {
  voice.cancel();
  cancelSpeech();
  speechTurn += 1;
  state.held = null;
  state.pending = null;
  state.draft = null;
  state.notice = { titleKey: "app.notSaved", bodyKey: "app.closedUnsaved" };
}

function goBack() {
  if (route.screen === "settings" && route.id !== "root") navigate("#settings");
  else navigate("#home");
}

/* ---------------- rendering ---------------- */

function applyStatic() {
  const L = state.lang;
  const automatic = getSettings().automation === "auto";
  document.documentElement.lang = L;
  for (const el of document.querySelectorAll("[data-label]")) el.innerHTML = label(el.dataset.label, {}, L);
  els.totalLabel.innerHTML = label("app.total", {}, L);
  els.holdHint.innerHTML = label(automatic ? "app.holdTap" : "app.hold", {}, L);
  els.search.placeholder = t("app.search", L);
  els.search.setAttribute("aria-label", t("app.search", L));
  els.text.placeholder = t("app.typePlaceholder", L);
  els.text.setAttribute("aria-label", t("type.title", L));
  els.send.setAttribute("aria-label", t("app.send", L));
  els.mic.setAttribute("aria-label", t(automatic ? "app.holdTap" : "nav.mic", L));
  els.back.setAttribute("aria-label", t("nav.back", L));
  els.typeChips.innerHTML = ["type.ex1", "type.ex2", "type.ex3"]
    .map((key) => `<button type="button" class="chip" data-example="${escapeHtml(t(key, L))}">${label(key, {}, L)}</button>`)
    .join("");
}

function renderHeader() {
  const L = state.lang;
  const { screen, id } = route;
  const customer = screen === "customer" ? findCustomerById(id) : null;
  const sub = screen === "settings" && id !== "root";
  const showBack = screen === "customer" || sub;

  els.back.hidden = !showBack;
  els.logo.hidden = showBack;
  els.logo.innerHTML = icon(screen === "reports" ? "report" : screen === "settings" ? "settings" : "khata");

  const brand = L === "en" ? "Bol Khata" : "बोल खाता";
  let title = brand;
  // Two lines at most: in Hindi the English sits on the second line.
  let subtitle = escapeHtml(L === "en" ? t("app.tagline", "en") : `Bol Khata · ${t("app.tagline", "en")}`);
  let action = "";
  if (screen === "home") action = "search";
  if (screen === "reports") {
    title = label("nav.reports", {}, L);
    subtitle = escapeHtml(formatToday(Date.now(), L === "en" ? "en-IN" : "hi-IN"));
  }
  if (screen === "customer") {
    title = escapeHtml(customer?.name || "");
    subtitle = escapeHtml(customer?.note || "");
  }
  if (screen === "settings") {
    title = label(settingsTitleKey(id), {}, L);
    subtitle = "";
  }
  els.pageTitle.innerHTML = title;
  els.pageSub.innerHTML = subtitle;
  els.barAction.hidden = !action;
  els.barAction.innerHTML = action ? icon(action) : "";
  els.barAction.setAttribute("aria-label", action ? t("app.search", L) : "");
}

function renderHome() {
  const L = state.lang;
  els.total.innerHTML = money(totalPending());
  const count = state.customers.length;
  els.countChip.innerHTML = label(count === 1 ? "home.countOne" : "home.count", { n: count }, L);
  const owing = state.customers.filter((c) => c.balance > 0).length;
  els.owingChip.innerHTML = label(owing === 1 ? "home.owingOne" : "home.owing", { n: owing }, L);
  const today = summaryToday();
  els.todayCredit.textContent = formatRupees(today.udhaar);
  els.todayPay.textContent = formatRupees(today.jama);

  const settings = getSettings();
  const { provider } = voice.engineInfo();
  const line = (code) => {
    const engine = provider.id === "browser" ? t("engine.browser", code) : provider.sttLabel || provider.label;
    return [
      tf("app.engine", { engine }, code),
      code === "en" ? "Local Smart Engine" : "स्थानीय स्मार्ट इंजन",
      t(`auto.${settings.automation}`, code),
    ].join(" · ");
  };
  els.engine.innerHTML = bilingual(line("hi"), line("en"), L);

  els.sorts.innerHTML = sortChipsHtml(state);
  els.sorts.hidden = count < 2;
  const { html, empty, noMatch } = customerListHtml(state);
  els.customers.innerHTML = html;
  els.customers.hidden = empty;
  els.empty.hidden = !empty;
  if (empty) {
    els.emptyTitle.innerHTML = label(noMatch ? "app.noMatch" : "app.emptyTitle", {}, L);
    els.emptyBody.innerHTML = noMatch ? "" : label("app.emptyBody", {}, L);
  }
}

function renderScreens() {
  if (route.screen === "customer" && !findCustomerById(route.id)) {
    // The customer was removed (for example by Undo): show the ledger.
    route = { screen: "home", id: "" };
    history.replaceState(null, "", "#home");
  }
  for (const name of ["home", "reports", "customer", "settings"]) els[name].hidden = route.screen !== name;
  renderHome();
  if (route.screen === "reports") els.reports.innerHTML = reportsHtml(state);
  if (route.screen === "customer") els.customer.innerHTML = customerScreenHtml(state, findCustomerById(route.id));
  for (const item of els.nav.querySelectorAll("[data-nav]")) {
    const current = item.dataset.nav === route.screen || (item.dataset.nav === "home" && route.screen === "customer");
    item.classList.toggle("on", current);
    if (current) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
}

function renderSheets() {
  const automatic = getSettings().automation === "auto";
  els.status.innerHTML = sheetHtml(view && automatic ? { ...view, voiceHint: DECISIONS.has(view.type) } : view, state.lang);
  els.status.hidden = !view;
  const wide = window.matchMedia(WIDE).matches;
if (typingOpen) {
  els.typeSlot.append(els.textform);
} else if (wide) {
  els.deskTalk.append(els.textform);
} else {
  els.typeSlot.append(els.textform);
}

els.typing.hidden = !typingOpen;
  els.veil.hidden = !view && els.typing.hidden;
}

function renderListening() {
  const L = state.lang;
  const listening = voiceState === "listening";
  const processing = voiceState === "processing" || state.busy;
  els.listen.hidden = !listening && !processing;
  // While a question is open the listening view shrinks to a banner.
  els.listen.classList.toggle("compact", Boolean(view && DECISIONS.has(view.type)));
  els.listen.classList.toggle("is-ready", listening && micReady);
  els.listen.classList.toggle("is-processing", !listening && processing);
  els.listenTitle.innerHTML = label(
    listening ? (micReady ? "app.speakNow" : "app.micStarting") : "app.processing",
    {},
    L
  );
  els.listenHint.innerHTML = listening ? label(voiceMode === "tap" ? "voice.tapHint" : "voice.releaseHint", {}, L) : "";
  els.listenCancel.hidden = !(listening && voiceMode === "tap");
  els.listenCancel.innerHTML = label("app.cancel", {}, L);

  const info = voice.engineInfo();
  els.mic.disabled = !info.available || state.busy || voiceState === "processing";
  els.mic.classList.toggle("is-listening", listening);
  els.mic.classList.toggle("is-ready", listening && micReady);
  els.mic.classList.toggle("is-processing", processing);
  els.mic.setAttribute("aria-pressed", String(listening));
}

function renderNotice() {
  const notice = state.notice;
  const show = Boolean(notice) && route.screen !== "settings";
  els.notice.hidden = !show;
  if (!show) {
    els.notice.innerHTML = "";
    return;
  }
  const L = state.lang;
  const title = notice.title ?? label(notice.titleKey, notice.vars || {}, L);
  const body = notice.body != null ? escapeHtml(notice.body) : notice.bodyKey ? label(notice.bodyKey, notice.vars || {}, L) : "";
  els.notice.innerHTML = `
    <span class="notice-icon">${icon("alert")}</span>
    <div class="notice-text">
      <strong>${title}</strong>
      <span>${body}</span>
      ${notice.settings ? `<button class="btn btn--mini" type="button" data-action="open-settings">${label("app.openSettings", {}, L)}</button>` : ""}
    </div>
    <button class="icon-btn" type="button" data-action="dismiss-notice" aria-label="${escapeHtml(t("app.dismiss", L))}">${icon("close")}</button>`;
}

function render() {
            queueMicrotask(() => {
                if (
                    route.screen === "home" &&
                    getSession()
                ) {
                    renderPremiumHome();
                }
            });
        
            queueMicrotask(() => {
                if (
                    route.screen === "reports" &&
                    getSession()
                ) {
                    renderBusinessAnalytics();
                }
            });
        
  applyStatic();
  renderScreens();
  renderHeader();
  renderSheets();
  renderListening();
  renderNotice();
}

function setView(next) {
  view = next;
  speechTurn += 1; // a pending "listen after speaking" belongs to the old view
  autoListens = 0;
  if (next) typingOpen = false;
  render();
  els.status.scrollTop = 0;
  if (next && DECISIONS.has(next.type)) {
    // Move focus to the first decision so keyboard and screen-reader users land on it.
    els.status.querySelector("button, input")?.focus({ preventScroll: true });
  }
}

/** @param {{titleKey?:string, title?:string, bodyKey?:string, body?:string, vars?:object, settings?:boolean}} notice */
function showNotice(notice) {
  state.notice = notice;
  renderNotice();
}

/* ---------------- reply rendering ---------------- */

function valuesFor(command, customer, extra = {}) {
  return {
    customer: customer?.name ?? command.customer_name ?? "",
    amount: command.amount,
    balance: customer?.balance ?? 0,
    ...extra,
  };
}

function renderSpoken(command, values) {
  const template = state.lang === "en" ? TEMPLATES_EN[command.intent] : command.spoken_reply;
  return renderReply(template, values, { lang: state.lang, script: "words" });
}

/** The reply in both languages, for the screen. */
function renderDisplay(command, values) {
  return {
    hi: renderReply(command.spoken_reply, values, { lang: "hi", script: "display" }),
    en: renderReply(TEMPLATES_EN[command.intent], values, { lang: "en", script: "display" }),
  };
}

/** A short spoken line in the app language. */
function say(key, values = {}) {
  return renderReply(phrase(key, state.lang), values, { lang: state.lang, script: "words" });
}

/**
 * Speak, then (in Automatic mode, with a question open) listen for the answer.
 * Listening starts only after the voice has finished, so the app never hears
 * its own question.
 */
function speakText(text) {
  lastSpoken = text;
  speechTurn += 1;
  const turn = speechTurn;
  let done = false;
  const after = () => {
    if (done || turn !== speechTurn) return;
    done = true;
    setTimeout(() => turn === speechTurn && maybeListen(), 350);
  };
  let spoke = false;
  try {
    spoke = speak(text, { lang: state.lang === "en" ? "en" : "hi", onEnd: after });
  } catch (err) {
    console.warn("speech failed", err);
  }
  // No voice installed, or a browser that never reports the end.
  setTimeout(after, spoke ? Math.min(14000, 2000 + text.length * 130) : 500);
}

function maybeListen() {
  if (getSettings().automation !== "auto") return;
  if (!view || !DECISIONS.has(view.type)) return;
  if (state.busy || voice.active || typingOpen || document.visibilityState !== "visible") return;
  if (autoListens >= MAX_AUTO_LISTENS) return;
  autoListens += 1;
  voiceMode = "tap";
  voice.retry();
}

function errorView(hintCode, heard = "") {
  const hint = HINTS[hintCode] || HINTS.resolver_error;
  return { type: "error", titleKey: hintCode === "empty" ? "app.noSpeech" : "app.notSaved", hint, heard };
}

/* ---------------- turn handling ---------------- */

async function handleTranscript(text, { source = "text", engine = "text" } = {}) {
  if (!getSession()) return;

  
  const trimmed = String(text ?? "").trim();
  lastInput = { source, text: trimmed };
  if (!trimmed) {
    setView(errorView("empty"));
    return;
  }
  if (state.busy) return;

  state.busy = true;
  typingOpen = false;
  els.interim.textContent = `“${trimmed}”`;
  render();

  try {
    if (await answerOpenCard(trimmed)) return;

    // A short reply to an open question fills in the missing piece.
    if (state.draft && view?.type === "ask") {
      const updated = answerDraft(state.draft, trimmed, roster());
      if (updated) {
        state.draft = updated;
        if (draftComplete(updated)) proposeDraft(updated);
        else showDraft(updated);
        return;
      }
    }

    const wanted = reportRequest(trimmed, roster());
    if (wanted) {
      openReport(wanted);
      return;
    }

    const rules = resolveTurn(trimmed, roster());
    const decision = understand({ transcript: trimmed, roster: roster(), rules, ai: null });

    if (decision.kind === "ask") {
      if (state.held) speakText(say("heldLost"));
      state.held = null;
      state.pending = null;
      state.draft = decision.draft;
      state.lastResult = null;
      showDraft(decision.draft);
    } else {
      const result = { ...decision.result, transcript: trimmed, engine, needsConfirm: decision.confirm };
      // A new entry replaces any half-finished question; reading does not.
      if (["add_credit", "record_payment", "clarify"].includes(result.command.intent)) state.draft = null;
      state.lastResult = result;
      await routeResult(result);
    }
  } catch (err) {
    console.error("turn failed", err);
    setView(errorView("resolver_error"));
  } finally {
    state.busy = false;
    els.interim.textContent = "";
    render();
  }
}

/* ---------------- answers by voice ---------------- */

/** "हाँ" / "no" / a name, said while a card is waiting. True when handled. */
async function answerOpenCard(text) {
  if (!view || !DECISIONS.has(view.type)) return false;
  const answer = yesNo(text);

  if (view.type === "held") {
        if (answer === "yes") {
            await confirmHeld();
            return true;
        }

        if (answer === "no") {
            ACTIONS["cancel-held"]();
            return true;
        }

        const correction = String(text || "").trim().match(
            /^(?:change amount to|make it|amount|change|correct|nahi|nahin|नहीं|रकम|राशि)\s+(\d+)\s*(?:rupees|rupaye|रुपये|kar do|कर दो)?$/i
        );

        if (correction && state.held) {
            const amount = Number(correction[1]);

            if (
                Number.isSafeInteger(amount) &&
                amount > 0 &&
                amount <= 1000000 &&
                !state.held.command.items?.length
            ) {
                const previous = state.held;
                state.held = null;

                hold({
                    command: {
                        ...previous.command,
                        amount
                    },
                    customerId: previous.customerId,
                    turnId: previous.turnId,
                    forceNew: previous.forceNew,
                    reason: "answer",
                    heard: text
                });

                return true;
            }

            speakText("Please enter a valid amount or cancel this transaction.");
            return true;
        }

        return false;
    }
  if (answer === "no") {
    ACTIONS.dismiss();
    return true;
  }
  if (view.type === "clarify" && state.pending) {
    if (answer === "yes" && view.isNew) {
      await createAndApply();
      return true;
    }
    // "मिस्त्री वाला" or a name picks one of the listed customers.
    const listed = (view.candidates || []).map((c) => ({ ...c, note: c.note || "" }));
    const words = tokenize(text);
    if (words.length <= 4 && !parseAmount(words).amount && !isLookup(text, roster())) {
      const byName = pickCustomer(matchCustomers(words, listed).matches).customer;
      const byNote = listed.filter((c) => c.note && tokenize(c.note).every((tok) => words.includes(tok)));
      const chosen = byName || (byNote.length === 1 ? byNote[0] : null);
      if (chosen) {
        await chooseCandidate(chosen.id);
        return true;
      }
    }
  }
  return false;
}

/* ---------------- ask for the missing piece ---------------- */

function recentCustomers(limit = 6) {
  return state.customers
    .slice()
    .sort((x, y) => (y.lastActivityAt || 0) - (x.lastActivityAt || 0))
    .slice(0, limit);
}

function showDraft(draft) {
  const ids = draft.candidateIds?.length ? new Set(draft.candidateIds) : null;
  const customers = ids ? state.customers.filter((c) => ids.has(c.id)) : recentCustomers();
  setView({ type: "ask", draft, customers, heard: draft.transcript });
  const who = draft.customerName || draft.newName;
  if (!who) speakText(say("askWho"));
  else if (!draft.amount) speakText(say("askAmount", { customer: who }));
  else speakText(say("askDirection", { customer: who, amount: draft.amount }));
}

function commandFromDraft(draft) {
  return makeCommand(intentFor(draft.direction), {
    customer_name: draft.customerName || draft.newName,
    items: draft.items,
    amount: draft.amount,
  });
}

/** A draft completed by voice is shown for one confirming tap. */
function proposeDraft(draft) {
        state.draft = null;

        const entry = {
            command: commandFromDraft(draft),
            customerId: draft.customerId,
            heard: draft.transcript
        };

        hold({
            ...entry,
            reason: "answer"
        });
    }

/** A draft completed by tapping: everything was on screen, so save it. */
async function advanceDraft(changes) {
  if (!state.draft) return;
  const draft = { ...state.draft, ...changes };
  state.draft = draft;
  if (!draftComplete(draft)) {
    showDraft(draft);
    return;
  }
  state.draft = null;
  await requestCommit({ command: commandFromDraft(draft), customerId: draft.customerId, heard: draft.transcript });
}

/* ---------------- saving ---------------- */

function targetCustomer(command, customerId) {
  return customerId ? findCustomerById(customerId) : findCustomer(command.customer_name);
}

/** Money received beyond what is owed is checked before it is saved. */
function isOverpayment(command, customer) {
  return command.intent === "record_payment" && command.amount > Math.max(0, customer?.balance ?? 0);
}

function hold({ command, customerId, reason, heard = "", turnId = uuid(), forceNew = false }) {
  if (state.held) speakText(say("heldLost"));
  const customer = forceNew ? null : targetCustomer(command, customerId);
  const overpay = isOverpayment(command, customer);
  const before = customer?.balance ?? 0;
  const after = before + (command.intent === "add_credit" ? command.amount : -command.amount);
  const name = customer?.name ?? command.customer_name;
  state.held = { command, turnId, customerId: customer?.id ?? null, forceNew };
  setView({
    type: "held",
    reason: overpay ? "overpay" : reason,
    kind: command.intent === "add_credit" ? "credit" : "payment",
    amount: command.amount,
    name,
    items: command.items,
    heard,
    before,
    after,
  });
  const line = overpay ? "checkFirst" : command.intent === "add_credit" ? "confirmCredit" : "confirmPayment";
  speakText(say(line, { customer: name, amount: command.amount }));
}

/** Save now, unless this payment needs a second look first. */
async function requestCommit({
        command,
        customerId,
        heard = "",
        turnId = uuid()
    }) {
        const customer = targetCustomer(command, customerId);

        hold({
            command,
            customerId: customer?.id ?? customerId,
            reason: "answer",
            heard,
            turnId
        });
    }

async function routeResult(result) {
  const command = result.command;
  const check = validateCommand(command);
  if (!check.ok) {
    console.error("invalid command", check.errors);
    setView(errorView("resolver_error"));
    return;
  }

  switch (command.intent) {
    case "add_credit":
    case "record_payment": {
      state.pending = null;
      // Manual: every entry waits for Yes. Semi: only large or AI-read ones.
      // Automatic: saves what is clear (payments beyond the balance still ask).
      const mode = getSettings().automation;
      const large = command.intent === "add_credit" && command.amount >= HIGH_VALUE_CREDIT;
      if (mode === "manual" || (mode === "semi" && (large || result.needsConfirm))) {
        hold({
          command,
          customerId: result.customerId,
          reason: result.needsConfirm ? "ai" : large ? "large" : "answer",
          heard: result.transcript,
        });
        return;
      }
      await requestCommit({ command, customerId: result.customerId, heard: result.transcript });
      return;
    }

    case "clarify": {
      state.pending = {
        command,
        action: result.action,
        turnId: uuid(),
        heard: result.transcript,
        candidates: result.candidates,
      };
      const isNew = result.hint === "new_customer";
      setView({
        type: "clarify",
        name: command.customer_name,
        amount: command.amount,
        kind: result.action === "add_credit" ? "credit" : result.action === "record_payment" ? "payment" : "",
        // A guessed new name may be wrong: offer existing customers too.
        candidates: isNew ? recentCustomers() : result.candidates,
        isNew,
        heard: result.transcript,
      });
      speakText(isNew ? say("newCustomer") : renderSpoken(command, { customer: command.customer_name }));
      return;
    }

    case "check_balance": {
      const customer = targetCustomer(command, result.customerId);
      if (!customer) {
        setView(errorView("unknown_customer", result.transcript));
        return;
      }
      showBalance(customer);
      return;
    }

    case "daily_summary":
      showSummary();
      return;

    case "send_reminder": {
      const customer = targetCustomer(command, result.customerId);
      if (!customer) {
        setView(errorView("unknown_customer", result.transcript));
        return;
      }
      showReminder(customer);
      return;
    }

    case "error":
    default:
      setView(errorView(result.hint || "out_of_domain", result.transcript));
      speakText(say("notUnderstood"));
  }
}

function balanceSpeech(customer) {
  const command = makeCommand("check_balance", { customer_name: customer.name });
  return renderSpoken(command, valuesFor(command, customer));
}

function showBalance(customer, extraKey = "") {
  setView({
    type: "balance",
    id: customer.id,
    name: customer.name,
    note: customer.note || "",
    balance: customer.balance,
    extraKey,
  });
  speakText(extraKey ? `${balanceSpeech(customer)} ${say("noReminder")}` : balanceSpeech(customer));
}

function summaryReply(period = "today") {
  const summary = period === "today" ? summaryToday() : totals(periodTxns(state.txns, period));
  const command = makeCommand("daily_summary");
  const values = { udhaar: summary.udhaar, jama: summary.jama, net: summary.net };
  return { summary, display: renderDisplay(command, values), spoken: renderSpoken(command, values) };
}

function showSummary() {
  const { summary, display, spoken } = summaryReply();
  setView({ type: "summary", ...summary, display });
  speakText(spoken);
}

/** A ready-written message with WhatsApp and Telegram buttons. */
function showShare(message, { titleKey, name = "", phone = "" }) {
  lastMessage = message;
  setView({
    type: "share",
    titleKey,
    name,
    message,
    whatsapp: whatsappLink(message, phone),
    telegram: telegramLink(message, location.origin),
  });
}

/** Reports go to the shopkeeper's own number when one is saved. */
function shareReport(kind) {
            if (kind !== "dues") {
                if (route.screen !== "reports") {
                    navigate("#reports");
                }

                setTimeout(() => {
                    try {
                        openReportSharing();
                    } catch (error) {
                        window.alert(error.message);
                    }
                }, 250);

                return;
            }
        
  const common = { customers: state.customers, lang: state.lang };
  const message =
    kind === "dues"
      ? duesText(common)
      : reportText({ ...common, txns: state.txns, period: state.report.period });
  showShare(message, { titleKey: kind === "dues" ? "rep.dues" : "rep.send", phone: getSettings().reportPhone });
}

/** "इस महीने का हिसाब", "रिपोर्ट भेजो", "कुल कितना बाकी है". */
function openReport({ period, share, dues }) {
  state.report.period = period;
  view = null;
  if (route.screen !== "reports") {
    history.pushState(null, "", "#reports");
    route = parseRoute();
  }
  render();
  window.scrollTo(0, 0);
  if (share) shareReport(dues ? "dues" : "report");
  else if (dues) speakText(renderSpoken(makeCommand("check_balance"), { customer: "", balance: totalPending() }));
  else speakText(summaryReply(period).spoken);
}

function showReminder(customer) {
  // Nothing owed means no reminder: say so instead of drafting a demand.
  if (customer.balance <= 0) {
    showBalance(customer, "app.noReminderNeeded");
    return;
  }
  const message = reminderMessage(customer, state.lang);
  showShare(message, { titleKey: "app.reminder", name: customer.name, phone: customer.phone || "" });
  const command = makeCommand("send_reminder", { customer_name: customer.name });
  speakText(renderSpoken(command, valuesFor(command, customer)));
}

async function commit(command, turnId, customerId, heard = "") {
  try {
    const applied = await applyCommand(command, turnId, { customerId });
    if (applied.duplicate) return;

    const customer = applied.customer;
    setView({
      type: "confirm",
      kind: command.intent === "add_credit" ? "credit" : "payment",
      amount: command.amount,
      name: customer.name,
      balance: customer.balance,
      items: command.items,
      heard,
    });
    speakText(renderSpoken(command, valuesFor(command, customer)));
  } catch (err) {
    console.error("save failed", err);
    showNotice({ titleKey: "app.storage", bodyKey: "app.storageBody" });
    setView(errorView("resolver_error"));
  }
}

/* ---------------- actions ---------------- */

async function confirmHeld() {
  const held = state.held;
  if (!held) return;
  state.held = null;
  let customerId = held.customerId;
  if (held.forceNew) customerId = (await createCustomer(held.command.customer_name, { forceNew: true })).id;
  await commit(held.command, held.turnId, customerId);
}

async function chooseCandidate(id) {
  const pending = state.pending;
  if (!pending || !pending.action) return;
  const customer = findCustomerById(id);
  if (!customer) return;

  state.pending = null;
  if (pending.action === "check_balance") {
    showBalance(customer);
    return;
  }
  if (pending.action === "send_reminder") {
    showReminder(customer);
    return;
  }
  // One tap applies the pending amount — even a large one: the card showed it.
  const command = makeCommand(pending.action, {
    customer_name: customer.name,
    items: pending.command.items,
    amount: pending.command.amount,
  });
  await requestCommit({ command, customerId: customer.id, turnId: pending.turnId, heard: pending.heard });
}

async function createAndApply() {
  const pending = state.pending;
  if (!pending || !pending.action) return;

  const name = String(pending.command.customer_name || "").trim();
  if (!name) {
    setView(errorView("missing_name"));
    return;
  }

  state.pending = null;
  const command = makeCommand(pending.action, {
    customer_name: name,
    items: pending.command.items,
    amount: pending.command.amount,
  });
  // Money "received" from someone brand new is checked before anything is created.
  if (command.intent === "record_payment") {
    hold({ command, reason: "overpay", heard: pending.heard, turnId: pending.turnId, forceNew: true });
    return;
  }
  try {
    const customer = await createCustomer(name, { forceNew: true });
    await commit(command, pending.turnId, customer.id, pending.heard);
  } catch (err) {
    console.error("create failed", err);
    setView(errorView("unknown_customer"));
  }
}

async function doUndo() {
  try {
    const undone = await undoLast();
    if (!undone) return;
    setView({ type: "info", titleKey: "app.undoDone" });
    speakText(say("undone"));
  } catch (err) {
    console.error("undo failed", err);
    showNotice({ titleKey: "app.storage", bodyKey: "app.storageBody" });
  }
}

async function copyMessage() {
  if (!lastMessage) return;
  try {
    await navigator.clipboard.writeText(lastMessage);
    showNotice({ titleKey: "app.copied", body: lastMessage });
  } catch {
    showNotice({ titleKey: "app.copy", body: lastMessage });
  }
}

function openType(prefill) {
  if (typeof prefill === "string") {
    els.text.value = prefill;
  }

  view = view && DECISIONS.has(view.type)
    ? view
    : null;

  typingOpen = true;

  if (window.matchMedia(WIDE).matches) {
    els.typeSlot.append(els.textform);
  }

  render();

  els.text.focus();
}

function retry() {
  if (lastInput.source === "text") {
    // A failed typed sentence comes back for editing.
    setView(null);
    openType(lastInput.text);
    return;
  }
  setView(null);
  voiceMode = "tap";
  if (!voice.retry()) openType();
}

async function exportBackup() {
  const warning = state.lang === "en" ? t("set.exportWarn", "en") : `${t("set.exportWarn", "hi")}\n\n${t("set.exportWarn", "en")}`;
  if (!window.confirm(warning)) return;
  const data = await exportLedger();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const name = `bol-khata-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = typeof File === "function" ? new File([blob], name, { type: "application/json" }) : null;
  try {
    if (file && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return;
    }
  } catch {
    /* fall back to a download */
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importBackup(text) {
  const L = state.lang;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    window.alert(t("set.importBad", L));
    return;
  }
  if (!data || data.version !== 1 || !Array.isArray(data.customers) || !Array.isArray(data.txns)) {
    window.alert(t("set.importBad", L));
    return;
  }
  const counts = { customers: data.customers.length, txns: data.txns.length };
  const ok = window.confirm(L === "en" ? tf("set.importConfirm", counts, "en") : `${tf("set.importConfirm", counts, "hi")}\n\n${tf("set.importConfirm", counts, "en")}`);
  if (!ok) return;
  const result = await importLedger(data);
  if (!result.ok) {
    window.alert(t("set.importBad", L));
    return;
  }
  // Import is a hard reset of session state.
  state.draft = null;
  state.held = null;
  state.pending = null;
  view = null;
  await initState();
  showNotice({ titleKey: "set.importDone" });
  navigate("#home");
}

function changeLanguage(code) {
  setLangPersisted(code);
  setLang(state.lang);
  lastSpoken = "";
  if (view && !DECISIONS.has(view.type)) view = null;
  if (route.screen === "settings") renderSettings(route.id);
  render();
}

const ACTIONS = {
  undo: () => doUndo(),
  hear: () => lastSpoken && speakText(lastSpoken),
  "ask-direction": (el) => advanceDraft({ direction: el.dataset.value }),
  "ask-amount": (el) => advanceDraft({ amount: Number(el.dataset.value), amountOptions: [] }),
  "ask-change-customer": () => {
    if (!state.draft) return;
    state.draft = { ...state.draft, customerId: null, customerName: "", newName: "", candidateIds: [] };
    showDraft(state.draft);
  },
  "ask-customer": (el) => {
    const customer = findCustomerById(el.dataset.id);
    if (customer) return advanceDraft({ customerId: customer.id, customerName: customer.name, newName: "", candidateIds: [] });
  },
  dismiss: () => {
    if (view?.type === "clarify") state.pending = null;
    if (view?.type === "ask") state.draft = null;
    setView(null);
  },
  retry: () => retry(),
  type: () => {
    const prefill = lastInput.source === "text" ? lastInput.text : "";
    setView(null);
    openType(prefill);
  },
  "confirm-held": () => confirmHeld(),
  "cancel-held": () => {
    state.held = null;
    setView(null);
  },
  choose: (el) => chooseCandidate(el.dataset.id),
  create: () => createAndApply(),
  "copy-message": () => copyMessage(),
  "send-report": () => shareReport("report"),
  "send-dues": () => shareReport("dues"),
  "send-statement": (el) => {
    const customer = findCustomerById(el.dataset.id);
    if (!customer) return;
    const message = statementText({ customer, txns: state.txns, lang: state.lang });
    showShare(message, { titleKey: "rep.statement", name: customer.name, phone: customer.phone || "" });
  },
  "open-customer": (el) => {
    view = null;
    navigate(`#customer/${encodeURIComponent(el.dataset.id)}`);
  },
  "open-today": () => {
    view = null;
    state.report.period = "today";
    navigate("#reports");
  },
  remind: (el) => {
    const customer = findCustomerById(el.dataset.id);
    if (customer) showReminder(customer);
  },
  "speak-balance": (el) => {
    const customer = findCustomerById(el.dataset.id);
    if (customer) speakText(balanceSpeech(customer));
  },
  "speak-report": () => speakText(summaryReply(state.report.period).spoken),
};

async function onAction(event) {
  const el = event.target.closest("[data-action]");
  if (!el) return;
  voice.cancel(); // a tap answers the question; stop listening for it
  await ACTIONS[el.dataset.action]?.(el);
}

/* ---------------- events ---------------- */

function startHold() {
  if (state.busy) return;
  voiceMode = "hold";
  voice.press();
}

/** Automatic mode: one tap starts, a pause (or a second tap) finishes. */
function micDown() {
  if (!getSession()) return;

  
  if (state.busy) return;
  if (getSettings().automation !== "auto") {
    startHold();
    return;
  }
  if (voice.active) {
    voice.finish();
    return;
  }
  speechTurn += 1;
  cancelSpeech();
  voiceMode = "tap";
  voice.retry();
}

els.mic.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  els.mic.setPointerCapture?.(event.pointerId);
  micDown();
});
els.mic.addEventListener("contextmenu", (event) => event.preventDefault());
window.addEventListener("pointerup", () => voice.release());
window.addEventListener("pointercancel", () => voice.cancel());

// Keyboard: hold Space or Enter on the focused mic.
els.mic.addEventListener("keydown", (event) => {
  if ((event.key === " " || event.key === "Enter") && !event.repeat) {
    event.preventDefault();
    micDown();
  }
});
els.mic.addEventListener("keyup", (event) => {
  if (event.key === " " || event.key === "Enter") {
    event.preventDefault();
    voice.release();
  }
});
els.listenCancel.addEventListener("click", () => voice.cancel());

// Backgrounded or screen locked mid-utterance: discard, save nothing.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") voice.cancel();
});
window.addEventListener("pagehide", () => voice.cancel());
window.addEventListener("online", render);
window.addEventListener("offline", render);
window.addEventListener("hashchange", onRoute);

els.textform.addEventListener("submit", (event) => {
  event.preventDefault();
  const value = els.text.value.trim();
  if (!value) return;
  els.text.value = "";
  els.text.blur();
  handleTranscript(value, { source: "text" });
});

els.typeChips.addEventListener("click", (event) => {
  const chip = event.target.closest("[data-example]");
  if (!chip) return;
  els.text.value = chip.dataset.example;
  els.text.focus();
});

els.search.addEventListener("input", () => {
  state.filter = els.search.value;
  renderHome();
});

els.sorts.addEventListener("click", (event) => {
  const chip = event.target.closest("[data-sort]");
  if (!chip) return;
  setSortPersisted(chip.dataset.sort);
  renderHome();
});

els.reports.addEventListener("click", (event) => {
  const period = event.target.closest("[data-period]")?.dataset.period;
  const order = event.target.closest("[data-order]")?.dataset.order;
  if (!period && !order) return;
  if (period) state.report.period = period;
  if (order) state.report.order = order;
  render();
});

els.app.addEventListener("click", (event) => {
  if (event.target.closest("#screen-settings, #notice")) return;
  onAction(event);
});
els.status.addEventListener("click", onAction);

els.status.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-form]");
  if (!form) return;
  event.preventDefault();
  const value = String(new FormData(form).get("value") || "").trim();
  if (!value) return;
  if (form.dataset.form === "ask-amount") {
    const amount = Math.round(Number(value));
    if (amount > 0 && amount <= 1000000) await advanceDraft({ amount, amountOptions: [] });
  } else {
    const existing = findCustomer(value);
    await advanceDraft(
      existing
        ? { customerId: existing.id, customerName: existing.name, newName: "", candidateIds: [] }
        : { newName: value, candidateIds: [] }
    );
  }
});

els.notice.addEventListener("click", (event) => {
  const el = event.target.closest("[data-action]");
  if (!el) return;
  state.notice = null;
  renderNotice();
  if (el.dataset.action === "open-settings") navigate("#settings/voice");
});

function closeOverlay() {
  if (typingOpen) {
    typingOpen = false;
    render();
  } else if (view && !DECISIONS.has(view.type)) {
    setView(null);
  }
}
els.veil.addEventListener("click", closeOverlay);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeOverlay();
});

els.nav.addEventListener("click", (event) => {
  const item = event.target.closest("[data-nav]");
  if (!item) return;
  const target = item.dataset.nav;
  if (target === "type") {
    if (typingOpen) closeOverlay();
    else openType();
    return;
  }
  navigate(`#${target}`);
});

els.back.addEventListener("click", goBack);
els.barAction.addEventListener("click", () => {
  els.search.focus();
  els.search.scrollIntoView({ block: "center", behavior: "smooth" });
});
els.engine.addEventListener("click", () => navigate("#settings/voice"));

/** Phones keep the mic in the bottom bar; wide screens give it a panel. */
function placeControls() {
  if (window.matchMedia(WIDE).matches) {
    els.deskTalk.prepend(els.mic);
    els.deskTalk.append(els.textform);
  } else {
    els.micSlot.append(els.mic);
    els.typeSlot.append(els.textform);
  }
}
window.matchMedia(WIDE).addEventListener?.("change", () => {
  voice.cancel();
  placeControls();
  render();
});

/* ---------------- boot ---------------- */

function capabilityNotice() {
  const info = voice.engineInfo();
  const L = state.lang;
  if (info.fallbackFrom) {
    if (noKeyNoticeShown) return;
    noKeyNoticeShown = true;
    showNotice({
      titleKey: "set.keyNotSet",
      bodyKey: "prov.no_key",
      vars: { provider: info.fallbackFrom.label },
      settings: true,
    });
    return;
  }
  if (!info.available) {
    if (info.reason === "insecure") showNotice({ titleKey: "app.insecure", bodyKey: "app.insecureBody" });
    else showNotice({ titleKey: "app.notSupported", bodyKey: "app.notSupportedBody", settings: true });
  } else {
    state.notice = null;
  }
}

async function boot() {
  applyAppearance();
  mountIcons();

  await mountAuthGate();

  try {
    await initState();
  } catch (err) {
    console.error("storage init failed", err);
    state.notice = { titleKey: "app.storage", bodyKey: "app.storageBody" };
  }

  setLang(state.lang);
  initVoices();
  initSettingsUI(els.settings, {
    getLang: () => state.lang,
    onChange: () => {
      noKeyNoticeShown = false;
      capabilityNotice();
      render();
    },
    onLanguage: changeLanguage,
    onExport: exportBackup,
    onImport: importBackup,
  });
  watchSystemMode(() => {
    if (route.screen === "settings") renderSettings(route.id);
  });

  placeControls();
  capabilityNotice();
  onRoute();

  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("./sw.js").catch((err) => console.warn("service worker", err));
  }
}

boot();
