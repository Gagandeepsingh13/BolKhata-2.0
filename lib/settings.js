
/**
 * BolKhata 2.0
 * Local-only application settings.
 * No external AI providers or API keys.
 */

const SETTINGS_KEY = "bol-khata:settings";

export const SETTINGS_VERSION = 1;

export const AUTOMATION = Object.freeze([
  "manual",
  "semi",
  "auto"
]);

export function defaultSettings() {
  return {
    version: SETTINGS_VERSION,
    stt: "browser",
    intent: "off",
    automation: "manual",
    reportPhone: ""
  };
}

function storage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function sanitizeSettings(value) {
  return {
    version: SETTINGS_VERSION,

    stt: "browser",

    intent: "off",

    automation: AUTOMATION.includes(value?.automation)
      ? value.automation
      : "manual",

    reportPhone: typeof value?.reportPhone === "string"
      ? value.reportPhone
      : ""
  };
}

export function loadSettings() {
  try {
    const local = storage();

    const raw = local?.getItem(SETTINGS_KEY);

    if (!raw) {
      return defaultSettings();
    }

    const parsed = JSON.parse(raw);

    const safeSettings = sanitizeSettings(parsed);

    // Remove legacy API keys and cloud model settings.
    try {
      local.setItem(
        SETTINGS_KEY,
        JSON.stringify(safeSettings)
      );
    } catch {
      // Continue with sanitized settings in memory.
    }

    return safeSettings;

  } catch {
    return defaultSettings();
  }
}

export function saveSettings(settings) {
  try {
    const local = storage();

    if (!local) {
      return false;
    }

    local.setItem(
      SETTINGS_KEY,
      JSON.stringify(sanitizeSettings(settings))
    );

    return true;

  } catch {
    return false;
  }
}
