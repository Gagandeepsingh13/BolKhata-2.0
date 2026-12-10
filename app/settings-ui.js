/** Settings pages for local ledger processing, appearance, language, backup and privacy. */
import { loadSettings, saveSettings } from "../lib/settings.js";
import { t as plain, label } from "../lib/i18n.js";
import { normalizePhone, prettyPhone } from "../lib/phone.js";
import { escapeHtml as esc } from "../lib/format.js";
import { icon } from "./icons.js";
import { loadAppearance, setAppearance, THEMES, effectiveMode } from "./appearance.js";

export const SETTINGS_PAGES = ["root", "voice", "automation", "reports", "appearance", "language", "backup", "privacy"];

// Labels are HTML (Hindi with English underneath); status texts stay plain.
const t = (key, lang) => label(key, {}, lang);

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

let settings = loadSettings();
let hooks = {};
let root;
let page = "root";

export function getSettings() {
  return settings;
}

// Compatibility with existing local-mode consumers.
export function voiceMode() {
  return "free";
}

export function settingsTitleKey(name) {
  return PAGE_TITLES[name] || PAGE_TITLES.root;
}

const lang = () => hooks.getLang?.() || "hi";

function persist() {
  saveSettings(settings);
  hooks.onChange?.(settings);
}

/* ---------------- building blocks ---------------- */

const navRow = (name, iconName, title, sub) => `
  <li><a class="row row--button" href="#settings/${name}" data-page="${name}">        
    <span class="badge accent">${icon(iconName)}</span>
    <span class="row-main"><b>${title}</b><span>${sub}</span></span>
    <span class="chevron">${icon("next")}</span>
  </a></li>`;

/* ---------------- pages ---------------- */

function rootPage() {
  const L = lang();
  const look = loadAppearance();
  const modeName = "Local Smart Engine";
  const language = L === "en" ? "English" : "हिन्दी + English";
  const automation = t(`auto.${settings.automation}`, L);
  return `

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

function voicePage() {
  const L = lang();

  const hindi = L !== "en";

  return `
    <div class="panel">
      <h2>${hindi ? "स्थानीय स्मार्ट इंजन" : "Local Smart Engine"}</h2>

      <p>
        ${hindi
          ? "लेन-देन और हिसाब आपके डिवाइस पर प्रोसेस होते हैं।"
          : "Transactions and ledger commands are processed on your device."}
      </p>

      <p>✓ Local command processing</p>
      <p>✓ Hindi and Hinglish support</p>
      <p>✓ No API key required</p>
      <p>✓ No external LLM required</p>

      <p class="hint">
        Browser voice recognition may require internet.
        Offline voice recognition is under development.
      </p>
    </div>`;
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
  return `<div class="panel panel--icon"><span class="seal accent">${icon("safe")}</span><p>${lang() === "en" ? "Ledger data and command processing stay on this device. Browser speech recognition and spoken replies may use online services. Sharing reports is optional and may require internet. Exported backups contain ledger data; keep them safe." : "खाते का डेटा और कमांड प्रोसेसिंग इसी डिवाइस पर रहती है। ब्राउज़र की आवाज़ पहचान और बोले गए जवाब ऑनलाइन सेवाओं का उपयोग कर सकते हैं। रिपोर्ट साझा करने के लिए इंटरनेट की आवश्यकता हो सकती है। बैकअप सुरक्षित रखें।"}</p></div>`;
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
  page = next;
  if (root) root.innerHTML = PAGES[page]();
}

/* ---------------- events ---------------- */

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
  if (phone) onPhone(phone);
}

async function onChange(event) {
  const target = event.target;
  if (target.matches("[data-import]") && target.files?.length) {
    const file = target.files[0];
    target.value = "";
    await hooks.onImport?.(await file.text());
  }
}

async function onClick(event) {
  const target = event.target.closest(
    "[data-act], [data-automation], [data-look-mode], [data-look-theme], [data-lang]"
  );
  if (!target) return;
  const { act, automation, lookMode, lookTheme, lang: code } = target.dataset;
  if (automation) {
    settings.automation = automation;
    persist();
    renderSettings();
  } else if (lookMode || lookTheme) {
    setAppearance(lookMode ? { mode: lookMode } : { theme: lookTheme });
    renderSettings();
  } else if (code) {
    hooks.onLanguage?.(code);
  } else if (act === "export") {
    await hooks.onExport?.();
  } else if (act === "import") {
    root.querySelector("[data-import]")?.click();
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
