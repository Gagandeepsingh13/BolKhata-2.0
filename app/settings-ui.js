/**
 * Settings pages: voice and AI (Free / Smart / Custom with bring-your-own
 * keys), appearance, language, backup and privacy. Provider choices are
 * generated from the registry, so a new provider appears automatically.
 */

import { providersWith, cloudProviders, getProvider } from "../lib/providers/index.js";
import { loadSettings, saveSettings, getKey, getModel, maskKey } from "../lib/settings.js";
import { ProviderError } from "../lib/providers/http.js";
import { t as plain, tf as plainf, label } from "../lib/i18n.js";
import { normalizePhone, prettyPhone } from "../lib/phone.js";
import { escapeHtml as esc } from "../lib/format.js";
import { icon } from "./icons.js";
import { loadAppearance, setAppearance, THEMES, effectiveMode } from "./appearance.js";

export const SETTINGS_PAGES = ["root", "voice", "automation", "reports", "appearance", "language", "backup", "privacy"];

// Labels are HTML (Hindi with English underneath); status texts stay plain.
const t = (key, lang) => label(key, {}, lang);
const tf = (key, vars, lang) => label(key, vars, lang);

const PAGE_TITLES = {
  root: "set.title",
  voice: "set.voiceRow",
  automation: "auto.title",
  reports: "set.reports",
  appearance: "set.appearance",
  language: "set.language",
  backup: "set.backup",
  privacy: "set.privacyRow",
};

/** Native names; the ones not yet built are shown as coming soon. */
const LANGUAGES = [
  { code: "hi", name: "हिन्दी", english: "Hindi with English" },
  { code: "en", name: "English", english: "English" },
  { name: "বাংলা", english: "Bengali" },
  { name: "मराठी", english: "Marathi" },
  { name: "ગુજરાતી", english: "Gujarati" },
  { name: "ਪੰਜਾਬੀ", english: "Punjabi" },
  { name: "ଓଡ଼ିଆ", english: "Odia" },
  { name: "অসমীয়া", english: "Assamese" },
];

/** Prefer these when a configured model is missing on the user's key. */
const MODEL_PREFERENCE = {
  gemini: { stt: [/flash-lite/, /flash/], intent: [/flash-lite/, /flash/] },
  groq: { stt: [/whisper-large-v3$/, /whisper/], intent: [/gpt-oss-120b/, /qwen/, /gpt-oss/, /llama/] },
  openai: { stt: [/mini-transcribe/, /transcribe/, /whisper/], intent: [/mini/, /gpt-4o/, /gpt/] },
};

let settings = loadSettings();
const status = {}; // providerId -> { kind: "ok"|"error"|"busy"|"warn", text }
let hooks = {};
let root;
let page = "root";
let chosenMode = null; // the mode the user tapped, until they leave the page
let pickedSmart = null; // provider tapped in Smart mode before a key exists

export function getSettings() {
  return settings;
}

export function settingsTitleKey(name) {
  return PAGE_TITLES[name] || PAGE_TITLES.root;
}

const lang = () => hooks.getLang?.() || "hi";

function persist() {
  saveSettings(settings);
  hooks.onChange?.(settings);
}

/** free: browser only · smart: one provider does both · custom: anything else */
export function voiceMode(value = settings) {
  if (value.stt === "browser" && value.intent === "off") return "free";
  if (value.stt === value.intent && value.stt !== "browser") return "smart";
  return "custom";
}

function smartPick() {
  if (pickedSmart) return pickedSmart;
  if (voiceMode() === "smart") return settings.stt;
  const withKey = cloudProviders().find((p) => getKey(settings, p.id));
  return withKey?.id || "groq";
}

/* ---------------- building blocks ---------------- */

const navRow = (name, iconName, title, sub) => `
  <li><a class="row row--button" href="#settings/${name}" data-page="${name}">
    <span class="badge accent">${icon(iconName)}</span>
    <span class="row-main"><b>${title}</b><span>${sub}</span></span>
    <span class="chevron">${icon("next")}</span>
  </a></li>`;

function statusLine(provider) {
  const L = lang();
  const state = status[provider.id];
  if (state) return `<p class="set-status set-status--${state.kind}" role="status">${state.kind === "ok" ? icon("done") : ""}<span>${esc(state.text)}</span></p>`;
  const key = getKey(settings, provider.id);
  return key
    ? `<p class="set-status"><span>${t("set.keySet", L)}</span><code>${esc(maskKey(key))}</code></p>`
    : `<p class="set-status set-status--muted">${t("set.keyNotSet", L)}</p>`;
}

function providerCard(provider, { title = true } = {}) {
  const L = lang();
  const key = getKey(settings, provider.id);
  const models = provider.capabilities
    .map(
      (cap) => `
      <label class="labelled"><span>${t(cap === "stt" ? "set.sttModel" : "set.intentModel", L)}</span>
        <input class="field mono" type="text" data-model="${provider.id}:${cap}"
          value="${esc(settings.models?.[provider.id]?.[cap] || "")}" placeholder="${esc(provider.models?.[cap] || "")}"
          autocomplete="off" spellcheck="false" /></label>`
    )
    .join("");

  return `
    <div class="prov" data-provider="${provider.id}">
      <div class="prov-head">
        ${title ? `<strong>${esc(provider.label)}</strong>` : ""}
        <a href="${esc(provider.keyUrl)}" target="_blank" rel="noopener noreferrer">${t("set.getKey", L)} ↗</a>
      </div>
      <div class="key-row">
        ${icon("key")}
        <input class="key-input mono" type="password" data-key="${provider.id}" value="${esc(key)}"
          placeholder="${esc(plain("set.keyPlaceholder", L))}" autocomplete="off" spellcheck="false"
          aria-label="${esc(provider.label)} API key" />
        <button class="icon-btn" type="button" data-act="toggle-key" data-id="${provider.id}" aria-label="${esc(plain("set.show", L))}">${icon("eye")}</button>
      </div>
      <div class="actions">
        <button class="btn btn--main" type="button" data-act="test" data-id="${provider.id}" ${key ? "" : "disabled"}>${t("set.test", L)}</button>
        <button class="btn" type="button" data-act="clear" data-id="${provider.id}" ${key ? "" : "disabled"}>${t("set.clear", L)}</button>
      </div>
      ${statusLine(provider)}
      <details class="models"><summary>${t("set.models", L)}</summary>${models}</details>
    </div>`;
}

/* ---------------- pages ---------------- */

function rootPage() {
  const L = lang();
  const mode = voiceMode();
  const look = loadAppearance();
  const modeName = t({ free: "set.modeFree", smart: "set.modeSmart", custom: "set.modeCustom" }[mode], L);
  const language = L === "en" ? "English" : "हिन्दी + English";
  const automation = t(`auto.${settings.automation}`, L);
  return `
    ${
      mode === "free"
        ? `<a class="hero hero--link" href="#settings/voice" data-page="voice">${icon("ai")}
             <span class="row-main"><b>${t("set.smartTitle", L)}</b><span>${t("set.smartSub", L)}</span></span>${icon("next")}</a>`
        : ""
    }
    <h2 class="sec">${t("set.app", L)}</h2>
    <ul class="list">
      ${navRow("voice", "awaaz", t("set.voiceRow", L), modeName)}
      ${navRow("automation", "flash", t("auto.title", L), automation)}
      ${navRow("reports", "report", t("set.reports", L), settings.reportPhone ? esc(prettyPhone(settings.reportPhone)) : t("set.reportsSub", L))}
      ${navRow("appearance", "rang", t("set.appearance", L), esc(`${plain(`look.${look.theme}`, L)} · ${plain(`look.${look.mode}`, L)}`))}
      ${navRow("language", "bhasha", t("set.language", L), esc(language))}
    </ul>
    <h2 class="sec">${t("set.data", L)}</h2>
    <ul class="list">
      ${navRow("backup", "save", t("set.backup", L), t("set.backupSub", L))}
      ${navRow("privacy", "safe", t("set.privacyRow", L), t("set.privacySub", L))}
    </ul>`;
}

function modeRow(attribute, active, iconName, title, sub) {
  return `
    <div class="opt ${active ? "on" : ""}">
      <button class="opt-head" type="button" ${attribute} aria-pressed="${active}">
        <span class="badge accent">${icon(iconName)}</span>
        <span class="row-main"><b>${title}</b><span>${sub}</span></span>
        <span class="radio" aria-hidden="true"></span>
      </button>
    </div>`;
}

function modeCard(mode, active, iconName, title, sub, inner = "") {
  return `
    <div class="opt ${active ? "on" : ""}">
      <button class="opt-head" type="button" data-voice-mode="${mode}" aria-pressed="${active}">
        <span class="badge accent">${icon(iconName)}</span>
        <span class="row-main"><b>${title}</b><span>${sub}</span></span>
        <span class="radio" aria-hidden="true"></span>
      </button>
      ${active && inner ? `<div class="opt-body">${inner}</div>` : ""}
    </div>`;
}

function engineChoices(name, list, selected, labelKey) {
  const L = lang();
  return list
    .map(
      (p) => `
      <label class="choice-row">
        <input type="radio" name="${name}" value="${p.id}" ${selected === p.id ? "checked" : ""} />
        <span>${p.id === "browser" ? t("engine.browser", L) : esc(p[labelKey] || p.label)}</span>
        ${p.needsKey ? `<em class="pill ${getKey(settings, p.id) ? "green" : "warn"}">${t(getKey(settings, p.id) ? "set.keySet" : "set.needsKey", L)}</em>` : ""}
      </label>`
    )
    .join("");
}

function voicePage() {
  const L = lang();
  const mode = chosenMode || voiceMode();
  const pick = smartPick();
  const provider = getProvider(pick);

  const smartBody = `
    <div class="seg" role="group">
      ${cloudProviders()
        .map((p) => `<button type="button" class="${p.id === pick ? "on" : ""}" data-smart="${p.id}">${esc(p.id === "gemini" ? "Gemini" : p.label)}</button>`)
        .join("")}
    </div>
    ${providerCard(provider, { title: false })}`;

  const customBody = `
    <h3 class="sec">${t("set.voice", L)}</h3>
    <div class="choices">${engineChoices("stt", providersWith("stt"), settings.stt, "sttLabel")}</div>
    <h3 class="sec">${t("set.ai", L)}</h3>
    <p class="hint">${t("set.aiHelp", L)}</p>
    <div class="choices">
      <label class="choice-row"><input type="radio" name="intent" value="off" ${settings.intent === "off" ? "checked" : ""} /><span>${t("set.off", L)}</span></label>
      ${engineChoices("intent", providersWith("intent"), settings.intent, "intentLabel")}
    </div>
    <h3 class="sec">${t("set.keys", L)}</h3>
    ${cloudProviders().map((p) => providerCard(p)).join("")}`;

  return `
    ${modeCard("free", mode === "free", "mic", t("set.modeFree", L), t("set.modeFreeSub", L))}
    ${modeCard("smart", mode === "smart", "ai", `${t("set.modeSmart", L)} <em class="tag">${t("set.best", L)}</em>`, t("set.modeSmartSub", L), smartBody)}
    ${modeCard("custom", mode === "custom", "settings", t("set.modeCustom", L), t("set.modeCustomSub", L), customBody)}
    <p class="hint hint--icon">${icon("safe")}<span>${tf("set.smartPrivacy", { provider: provider.id === "gemini" ? "Google" : provider.label }, L)}</span></p>`;
}

function automationPage() {
  const L = lang();
  const icons = { manual: "hand", semi: "done", auto: "flash" };
  return `
    ${Object.keys(icons)
      .map((mode) =>
        modeRow(`data-automation="${mode}"`, settings.automation === mode, icons[mode], t(`auto.${mode}`, L), t(`auto.${mode}Sub`, L))
      )
      .join("")}
    <p class="hint hint--icon">${icon("safe")}<span>${t("auto.note", L)}</span></p>`;
}

function reportsPage() {
  const L = lang();
  return `
    <div class="panel">
      <label class="labelled"><b>${t("set.reportPhone", L)}</b>
        <input class="field mono" type="tel" inputmode="numeric" data-report-phone maxlength="16"
          value="${esc(settings.reportPhone ? prettyPhone(settings.reportPhone) : "")}" placeholder="98765 43210" autocomplete="tel" />
      </label>
      <p class="set-status" data-phone-status></p>
      <p class="hint">${t("set.reportPhoneHelp", L)}</p>
      <a class="btn btn--main" href="#reports">${icon("report")}${t("rep.send", L)}</a>
    </div>`;
}

function appearancePage() {
  const L = lang();
  const look = loadAppearance();
  const modes = [
    ["auto", "auto"],
    ["light", "sun"],
    ["dark", "moon"],
  ];
  return `
    <h2 class="sec">${t("look.mode", L)}</h2>
    <div class="seg" role="group">
      ${modes
        .map(([mode, iconName]) => `<button type="button" class="${look.mode === mode ? "on" : ""}" data-look-mode="${mode}" aria-pressed="${look.mode === mode}">${icon(iconName)}${t(`look.${mode}`, L)}</button>`)
        .join("")}
    </div>
    <h2 class="sec">${t("look.colour", L)}</h2>
    ${THEMES.map(
      (theme) => `
      <div class="opt ${look.theme === theme ? "on" : ""}">
        <button class="opt-head" type="button" data-look-theme="${theme}" aria-pressed="${look.theme === theme}">
          <span class="swatch" data-t="${theme}" data-m="${effectiveMode(look.mode)}" aria-hidden="true"><i></i><u></u></span>
          <span class="row-main"><b>${t(`look.${theme}`, L)}</b><span>${t(`look.${theme}Sub`, L)}</span></span>
          <span class="radio" aria-hidden="true"></span>
        </button>
      </div>`
    ).join("")}
    <p class="hint">${t("look.autoHelp", L)}</p>`;
}

function languagePage() {
  const L = lang();
  return `
    <div class="langs">
      ${LANGUAGES.map((item) =>
        item.code
          ? `<button type="button" class="lang ${item.code === L ? "on" : ""}" data-lang="${item.code}" aria-pressed="${item.code === L}">
               <span><b>${item.name}</b><span>${item.english}</span></span>${item.code === L ? icon("done") : ""}</button>`
          : `<button type="button" class="lang lang--soon" disabled>
               <span><b>${item.name}</b><span>${t("lang.soon", L)}</span></span></button>`
      ).join("")}
    </div>
    <p class="hint">${t("lang.help", L)}</p>`;
}

function backupPage() {
  const L = lang();
  return `
    <div class="panel">
      <p>${t("set.backupHelp", L)}</p>
      <button class="btn btn--main" type="button" data-act="export">${icon("save")}${t("set.export", L)}</button>
      <button class="btn" type="button" data-act="import">${icon("load")}${t("set.import", L)}</button>
      <input type="file" accept="application/json,.json" data-import hidden />
    </div>`;
}

function privacyPage() {
  return `<div class="panel panel--icon"><span class="seal accent">${icon("safe")}</span><p>${t("set.privacy", lang())}</p></div>`;
}

const PAGES = {
  root: rootPage,
  voice: voicePage,
  automation: automationPage,
  reports: reportsPage,
  appearance: appearancePage,
  language: languagePage,
  backup: backupPage,
  privacy: privacyPage,
};

export function renderSettings(name = page) {
  const next = SETTINGS_PAGES.includes(name) ? name : "root";
  if (next !== page) {
    chosenMode = null;
    pickedSmart = null;
  }
  page = next;
  if (root) root.innerHTML = PAGES[page]();
}

/* ---------------- events ---------------- */

function pickModel(providerId, capability, available) {
  for (const re of MODEL_PREFERENCE[providerId]?.[capability] || []) {
    const hit = available.find((id) => re.test(id));
    if (hit) return hit;
  }
  return null;
}

async function testKey(providerId) {
  const provider = getProvider(providerId);
  const key = getKey(settings, providerId);
  if (!provider || !key) return;
  const L = lang();
  status[providerId] = { kind: "busy", text: plain("set.testing", L) };
  renderSettings();
  const smart = (chosenMode || voiceMode()) === "smart";

  try {
    const { models } = await provider.test(key);
    const notes = [plain("set.keyOk", L)];
    if (models.length) {
      for (const cap of provider.capabilities) {
        const want = getModel(settings, provider, cap);
        if (models.includes(want)) continue;
        const next = pickModel(providerId, cap, models);
        if (next) {
          settings.models[providerId] = { ...(settings.models[providerId] || {}), [cap]: next };
          notes.push(plainf("set.modelSwitched", { model: want, next }, L));
        } else {
          notes.push(plainf("set.modelMissing", { model: want }, L));
        }
      }
    }
    // In Smart mode the key does both jobs. Elsewhere a working key turns AI
    // understanding on (and says so); it can be switched off.
    if (smart) setBoth(providerId);
    else if (settings.intent === "off" && provider.capabilities.includes("intent")) settings.intent = providerId;
    if (settings.intent === providerId) notes.push(plainf("app.aiOn", { provider: provider.intentLabel || provider.label }, L));
    persist();
    status[providerId] = { kind: "ok", text: notes.join(" ") };
  } catch (err) {
    // A rejected key must not stay in charge of the microphone.
    if (err?.code === "bad_key" && settings.stt === providerId && settings.intent === providerId) {
      setBoth(null);
      persist();
    }
    const code = err instanceof ProviderError ? err.code : "bad_response";
    const detail = err?.detail ? ` (${String(err.detail).slice(0, 120)})` : "";
    status[providerId] = { kind: "error", text: plainf(`prov.${code}`, { provider: provider.label }, L) + detail };
  }
  renderSettings();
}

/** Empty clears the number; a partial one is not saved. */
function onPhone(input) {
  const L = lang();
  const value = input.value.trim();
  const canonical = value ? normalizePhone(value) : "";
  const line = root.querySelector("[data-phone-status]");
  if (canonical === null) {
    line.textContent = plain("set.phoneBad", L);
    line.className = "set-status set-status--warn";
    return;
  }
  settings.reportPhone = canonical;
  persist();
  line.textContent = canonical ? plain("set.phoneOk", L) : "";
  line.className = canonical ? "set-status set-status--ok" : "set-status";
}

function onInput(event) {
  const phone = event.target.closest("[data-report-phone]");
  if (phone) {
    onPhone(phone);
    return;
  }
  const keyInput = event.target.closest("[data-key]");
  if (keyInput) {
    const id = keyInput.dataset.key;
    const value = keyInput.value.trim();
    if (value) settings.keys[id] = value;
    else delete settings.keys[id];
    delete status[id];
    const provider = getProvider(id);
    const prefixes = [provider?.keyPrefix].flat().filter(Boolean);
    if (value && prefixes.length && !prefixes.some((p) => value.startsWith(p))) {
      status[id] = { kind: "warn", text: plainf("set.keyPrefix", { provider: provider.label, prefix: prefixes.join(" / ") }, lang()) };
    }
    if ((chosenMode || voiceMode()) === "smart") {
      pickedSmart = id;
      setBoth(value ? id : null);
    }
    persist();
    // Enable the buttons without re-rendering, so the caret and focus stay put.
    for (const button of root.querySelectorAll(`[data-act="test"][data-id="${id}"], [data-act="clear"][data-id="${id}"]`)) {
      button.disabled = !value;
    }
    return;
  }
  const modelInput = event.target.closest("[data-model]");
  if (modelInput) {
    const [id, cap] = modelInput.dataset.model.split(":");
    const value = modelInput.value.trim();
    const current = { ...(settings.models[id] || {}) };
    if (value) current[cap] = value;
    else delete current[cap];
    settings.models[id] = current;
    persist();
  }
}

async function onChange(event) {
  const target = event.target;
  if (target.matches('input[type="radio"]')) {
    if (target.name === "stt") settings.stt = target.value;
    if (target.name === "intent") settings.intent = target.value;
    chosenMode = "custom";
    persist();
    renderSettings();
    return;
  }
  if (target.matches("[data-import]") && target.files?.length) {
    const file = target.files[0];
    target.value = "";
    await hooks.onImport?.(await file.text());
  }
}

/** One provider for listening and understanding; null returns to Free. */
function setBoth(id) {
  settings.stt = id || "browser";
  settings.intent = id || "off";
}

async function onClick(event) {
  const target = event.target.closest(
    "[data-act], [data-voice-mode], [data-automation], [data-smart], [data-look-mode], [data-look-theme], [data-lang]"
  );
  if (!target) return;
  const { act, id, voiceMode: mode, automation, smart, lookMode, lookTheme, lang: code } = target.dataset;

  if (automation) {
    settings.automation = automation;
    persist();
    renderSettings();
  } else if (mode) {
    chosenMode = mode;
    if (mode === "free") {
      settings.stt = "browser";
      settings.intent = "off";
      persist();
    } else if (mode === "smart") {
      const id = smartPick();
      if (getKey(settings, id)) {
        setBoth(id);
        persist();
      }
    }
    renderSettings();
  } else if (smart) {
    pickedSmart = smart;
    chosenMode = "smart";
    if (getKey(settings, smart)) {
      setBoth(smart);
      persist();
    }
    renderSettings();
  } else if (lookMode || lookTheme) {
    setAppearance(lookMode ? { mode: lookMode } : { theme: lookTheme });
    renderSettings();
  } else if (code) {
    hooks.onLanguage?.(code);
  } else if (act === "toggle-key") {
    const input = root.querySelector(`[data-key="${id}"]`);
    input.type = input.type === "password" ? "text" : "password";
  } else if (act === "test") {
    await testKey(id);
  } else if (act === "clear") {
    delete settings.keys[id];
    delete status[id];
    if (settings.stt === id && settings.intent === id) setBoth(null);
    persist();
    renderSettings();
  } else if (act === "export") {
    await hooks.onExport?.();
  } else if (act === "import") {
    root.querySelector("[data-import]").click();
  }
}

/**
 * @param {HTMLElement} el container for the settings pages
 * @param {{getLang:Function, onChange?:Function, onLanguage?:Function,
 *          onExport?:Function, onImport?:Function}} h
 */
export function initSettingsUI(el, h) {
  root = el;
  hooks = h;
  root.addEventListener("input", onInput);
  root.addEventListener("change", onChange);
  root.addEventListener("click", onClick);
}
