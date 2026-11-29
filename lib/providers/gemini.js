/**
 * Google Gemini adapter: speech-to-text by sending the recording inline to
 * generateContent, and intent via structured JSON output.
 */

import { ProviderError, requestJson, parseJsonText, blobToBase64 } from "./http.js";
import { TRANSCRIBE_INSTRUCTION, intentInstruction, INTENT_SCHEMA } from "./prompts.js";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

function textOf(body) {
  const parts = body?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) {
    const reason = body?.promptFeedback?.blockReason || body?.candidates?.[0]?.finishReason;
    throw new ProviderError("bad_response", reason ? `No text (${reason})` : "No text in response");
  }
  return parts.map((p) => p.text || "").join("").trim();
}

/** @type {import("./index.js").Provider} */
export const gemini = {
  id: "gemini",
  label: "Google Gemini",
  sttLabel: "Gemini (audio)",
  intentLabel: "Gemini",
  capabilities: ["stt", "intent"],
  needsKey: true,
  keyUrl: "https://aistudio.google.com/app/apikey",
  // AI Studio issues "AIza…" and newer "AQ.…" keys.
  keyPrefix: ["AIza", "AQ."],
  note: "Free tier available. Audio is sent to Google when Gemini voice is selected.",
  models: { stt: "gemini-3.5-flash-lite", intent: "gemini-3.5-flash-lite" },
  audioFormat: "wav", // Gemini's documented audio types exclude webm; we send 16 kHz WAV

  async test(key, { signal } = {}) {
    if (!key) throw new ProviderError("no_key");
    const body = await requestJson(`${BASE}/models?pageSize=200`, {
      headers: { "x-goog-api-key": key },
      timeoutMs: 12000,
      signal,
    });
    const ids = Array.isArray(body?.models)
      ? body.models
          .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
          .map((m) => String(m.name).replace(/^models\//, ""))
      : [];
    return { ok: true, models: ids };
  },

  async transcribe(audio, { key, model, prompt, signal } = {}) {
    if (!key) throw new ProviderError("no_key");
    const data = await blobToBase64(audio);
    const body = await requestJson(`${BASE}/models/${encodeURIComponent(model || this.models.stt)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: `${TRANSCRIBE_INSTRUCTION}\n${prompt || ""}` },
              { inline_data: { mime_type: audio.type || "audio/wav", data } },
            ],
          },
        ],
        generationConfig: { temperature: 0, maxOutputTokens: 256 },
      }),
      timeoutMs: 25000,
      signal,
    });
    return { text: textOf(body).replace(/^["“]|["”]$/g, "").trim() };
  },

  async parseIntent(transcript, { key, model, names = [], signal, timeoutMs = 12000 } = {}) {
    if (!key) throw new ProviderError("no_key");
    const body = await requestJson(`${BASE}/models/${encodeURIComponent(model || this.models.intent)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: intentInstruction(names) }] },
        contents: [{ role: "user", parts: [{ text: String(transcript).slice(0, 500) }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: INTENT_SCHEMA,
        },
      }),
      timeoutMs,
      signal,
    });
    return parseJsonText(textOf(body));
  },
};
