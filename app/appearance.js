/**
 * Colour theme and light/dark choice. "auto" follows the device setting.
 * app/theme-boot.js applies the saved choice before first paint.
 */

export const APPEARANCE_KEY = "bol-khata:appearance";
export const THEMES = ["indigo", "emerald", "gold"];
export const MODES = ["auto", "light", "dark"];

const darkQuery = () => globalThis.matchMedia?.("(prefers-color-scheme: dark)");

export function loadAppearance() {
  const base = { theme: "indigo", mode: "auto" };
  try {
    const saved = JSON.parse(localStorage.getItem(APPEARANCE_KEY) || "{}");
    return {
      theme: THEMES.includes(saved.theme) ? saved.theme : base.theme,
      mode: MODES.includes(saved.mode) ? saved.mode : base.mode,
    };
  } catch {
    return base;
  }
}

export function effectiveMode(mode) {
  if (mode === "light" || mode === "dark") return mode;
  return darkQuery()?.matches ? "dark" : "light";
}

export function applyAppearance(choice = loadAppearance()) {
  const root = document.documentElement;
  root.dataset.t = choice.theme;
  root.dataset.m = effectiveMode(choice.mode);
  const bar = getComputedStyle(root).getPropertyValue("--bg").trim();
  if (bar) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bar);
  return choice;
}

export function setAppearance(changes) {
  const next = { ...loadAppearance(), ...changes };
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(next));
  } catch {
    /* storage may be blocked: still apply for this visit */
  }
  return applyAppearance(next);
}

export function watchSystemMode(onChange) {
  darkQuery()?.addEventListener?.("change", () => {
    applyAppearance();
    onChange?.();
  });
}
