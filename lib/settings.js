
/**
 * BolKhata 2.0
 * Local application settings.
 *
 * No external API keys or cloud LLM configuration.
 * User preferences are stored locally on the device.
 */

const SETTINGS_KEY = "bol-khata:settings";

export const SETTINGS_VERSION = 1;

export const AUTOMATION = Object.freeze([
  "manual",
  "semi",
  "auto"
]);

/* ---------------- Default settings ---------------- */

export function defaultSettings() {
  return {
    version: SETTINGS_VERSION,
    stt: "browser",
    intent: "off",
    automation: "manual",
    reportPhone: "",
    keys: {},
    models: {}
  };
}

/* ---------------- Local storage ---------------- */

function storage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/* ---------------- Load settings ---------------- */

export function loadSettings() {
  const base = defaultSettings();

  try {
    const raw = storage()?.getItem(SETTINGS_KEY);

    if (!raw) return base;

    const parsed = JSON.parse(raw);

    if (!parsed || typeof parsed !== "object") {
      return base;
    }

    return {
      ...base,
      stt: "browser",
      intent: "off",
      automation: AUTOMATION.includes(parsed.automation)
        ? parsed.automation
        : base.automation,
      reportPhone:
        typeof parsed.reportPhone === "string"
          ? parsed.reportPhone
          : "",
      keys: {},
      models: {}
    };

  } catch {
    return base;
  }
}

/* ---------------- Save settings ---------------- */

export function saveSettings(settings) {
  try {
    const local = storage();

    if (!local) return false;

    const safeSettings = {
      version: SETTINGS_VERSION,
      stt: "browser",
      intent: "off",
      automation: AUTOMATION.includes(settings?.automation)
        ? settings.automation
        : "manual",
      reportPhone:
        typeof settings?.reportPhone === "string"
          ? settings.reportPhone
          : "",
      keys: {},
      models: {}
    };

    local.setItem(
      SETTINGS_KEY,
      JSON.stringify(safeSettings)
    );

    return true;

  } catch {
    return false;
  }
}

/* ---------------- Temporary compatibility ---------------- */

/**
 * External API keys are disabled.
 * Retained temporarily for existing module imports.
 */
export function getKey(settings, providerId) {
  return "";
}

/**
 * External AI models are disabled.
 */
export function getModel(settings, provider, capability) {
  return "";
}

/**
 * API key display is disabled.
 */
export function maskKey(key) {
  return "";
}
