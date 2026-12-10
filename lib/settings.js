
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
      models: {},
    };
  } catch {
    return base;
  }
}
