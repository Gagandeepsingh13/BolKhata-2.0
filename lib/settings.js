/**
 * User settings, including bring-your-own API keys.
 *
 * Keys live only in this browser's localStorage on the shopkeeper's device.
 * They are never written to the repository, the Docker image or any server
 * of ours: the app calls the chosen provider directly from the browser.
 */

const SETTINGS_KEY = "bol-khata:settings";

export const SETTINGS_VERSION = 1;
export const AUTOMATION = Object.freeze(["manual", "semi", "auto"]);

/** @returns {import("./providers/index.js").Settings} */
export function defaultSettings() {
  return {
    version: SETTINGS_VERSION,
    stt: "browser", // speech-to-text engine id
    intent: "off", // AI fallback id, or "off"
    automation: "manual", // how entries save: "manual" | "semi" | "auto"
    reportPhone: "", // own WhatsApp number for reports ("91…"), optional
    keys: {}, // { [providerId]: string }
    models: {}, // { [providerId]: { stt?: string, intent?: string } }
  };
}

function storage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadSettings() {
  const base = defaultSettings();
  try {
    const raw = storage()?.getItem(SETTINGS_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return base;
    return {
      ...base,
      stt: typeof parsed.stt === "string" ? parsed.stt : base.stt,
      intent: typeof parsed.intent === "string" ? parsed.intent : base.intent,
      automation: AUTOMATION.includes(parsed.automation) ? parsed.automation : base.automation,
      reportPhone: typeof parsed.reportPhone === "string" ? parsed.reportPhone : "",
      keys: parsed.keys && typeof parsed.keys === "object" ? { ...parsed.keys } : {},
      models: parsed.models && typeof parsed.models === "object" ? { ...parsed.models } : {},
    };
  } catch {
    return base;
  }
}

/** @returns {boolean} true when persisted */
export function saveSettings(settings) {
  try {
    storage()?.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, version: SETTINGS_VERSION }));
    return true;
  } catch {
    return false;
  }
}

export function getKey(settings, providerId) {
  const key = settings?.keys?.[providerId];
  return typeof key === "string" ? key.trim() : "";
}

export function getModel(settings, provider, capability) {
  const custom = settings?.models?.[provider.id]?.[capability];
  return (typeof custom === "string" && custom.trim()) || provider.models?.[capability] || "";
}

/** "gsk_abcdef123456" -> "gsk_…3456" — enough to recognise, not to reuse. */
export function maskKey(key) {
  const k = String(key || "");
  if (!k) return "";
  if (k.length <= 8) return "•".repeat(k.length);
  return `${k.slice(0, 4)}…${k.slice(-4)}`;
}
