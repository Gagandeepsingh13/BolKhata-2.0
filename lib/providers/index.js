/**
 * Provider registry — the one place that knows which speech and AI services
 * exist. To add a service, write an adapter that matches `Provider` and add
 * it to PROVIDERS. Nothing else in the app needs to change: the Settings
 * screen, key testing and the voice pipeline all read this list.
 *
 * @typedef {"stt"|"intent"} Capability
 *
 * @typedef {Object} Provider
 * @property {string} id                 stable id stored in settings
 * @property {string} label              shown in Settings
 * @property {string} [sttLabel]         label in the speech-engine list
 * @property {string} [intentLabel]      label in the AI-fallback list
 * @property {Capability[]} capabilities what it can do
 * @property {boolean} needsKey
 * @property {string} [keyUrl]           where to get a key
 * @property {string|string[]} [keyPrefix] expected key prefix(es), for a soft hint
 * @property {string} [note]             one-line privacy/cost note
 * @property {{stt?:string, intent?:string}} [models] default models
 * @property {"native"|"wav"|"stream"} [audioFormat]
 * @property {(key:string, opts?:object)=>Promise<{ok:boolean, models:string[]}>} [test]
 * @property {(audio:Blob, opts:object)=>Promise<{text:string}>} [transcribe]
 * @property {(text:string, opts:object)=>Promise<object>} [parseIntent]
 *
 * @typedef {Object} Settings
 * @property {number} version
 * @property {string} stt     provider id for speech-to-text
 * @property {string} intent  provider id for the AI fallback, or "off"
 * @property {Record<string,string>} keys
 * @property {Record<string,{stt?:string,intent?:string}>} models
 */

import { createOpenAICompatible } from "./openai-compatible.js";
import { gemini } from "./gemini.js";
import { getKey } from "../settings.js";

/** The browser's own recogniser: free, keyless, streams interim text. */
export const browser = {
  id: "browser",
  label: "Browser voice (free)",
  capabilities: ["stt"],
  needsKey: false,
  note: "Built into Chrome and Edge. Needs internet; no key.",
  audioFormat: "stream",
};

export const groq = createOpenAICompatible({
  id: "groq",
  label: "Groq",
  sttLabel: "Groq Whisper",
  intentLabel: "Groq (Llama)",
  baseUrl: "https://api.groq.com/openai/v1",
  keyUrl: "https://console.groq.com/keys",
  keyPrefix: "gsk_",
  note: "Fast Whisper speech-to-text. Free tier available. Audio is sent to Groq.",
  // large-v3 over turbo: in noisy Hindi tests turbo misheard amounts.
  models: { stt: "whisper-large-v3", intent: "openai/gpt-oss-120b" },
  // Reasoning models: keep thinking short so a spoken turn stays fast.
  intentParams: (model) =>
    /gpt-oss/.test(model) ? { reasoning_effort: "low" } : /qwen/.test(model) ? { reasoning_effort: "none" } : {},
});

export const openai = createOpenAICompatible({
  id: "openai",
  label: "OpenAI",
  sttLabel: "OpenAI (transcribe)",
  intentLabel: "OpenAI (GPT)",
  baseUrl: "https://api.openai.com/v1",
  keyUrl: "https://platform.openai.com/api-keys",
  keyPrefix: "sk-",
  note: "Paid. Audio is sent to OpenAI when OpenAI voice is selected.",
  models: { stt: "gpt-4o-mini-transcribe", intent: "gpt-4o-mini" },
});

/** Display order in Settings. */
export const PROVIDERS = [browser, groq, gemini, openai];

export function getProvider(id) {
  return PROVIDERS.find((p) => p.id === id) || null;
}

export function providersWith(capability) {
  return PROVIDERS.filter((p) => p.capabilities.includes(capability));
}

export function cloudProviders() {
  return PROVIDERS.filter((p) => p.needsKey);
}

/**
 * Which speech engine to use right now.
 * A cloud engine without a key falls back to the browser and says why.
 * @returns {{provider: Provider, fallbackFrom: Provider|null}}
 */
export function resolveSttProvider(settings) {
  const chosen = getProvider(settings?.stt) || browser;
  if (chosen.needsKey && !getKey(settings, chosen.id)) {
    return { provider: browser, fallbackFrom: chosen };
  }
  return { provider: chosen, fallbackFrom: null };
}

/**
 * AI providers to try, in order: the chosen one, then any other with a saved
 * key (used only when the chosen one is busy, over quota or unreachable).
 */
export function intentProviderChain(settings) {
  const first = resolveIntentProvider(settings);
  if (!first) return [];
  const others = PROVIDERS.filter(
    (p) => p !== first && p.capabilities.includes("intent") && p.needsKey && getKey(settings, p.id)
  );
  return [first, ...others];
}

/** The chosen AI provider, or null when off or keyless. */
export function resolveIntentProvider(settings) {
  if (!settings || settings.intent === "off") return null;
  const p = getProvider(settings.intent);
  if (!p || !p.capabilities.includes("intent")) return null;
  if (p.needsKey && !getKey(settings, p.id)) return null;
  return p;
}
