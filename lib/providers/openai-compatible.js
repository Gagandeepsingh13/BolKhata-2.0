/**
 * Adapter for any OpenAI-compatible API: `/audio/transcriptions` for speech
 * and `/chat/completions` (JSON mode) for intent. Groq and OpenAI are
 * presets; another compatible vendor is one more `createOpenAICompatible`
 * call in providers/index.js.
 */

import { ProviderError, requestJson, parseJsonText } from "./http.js";
import { intentInstruction } from "./prompts.js";

/**
 * @param {{id:string, label:string, baseUrl:string, keyUrl:string,
 *          keyPrefix?:string, models:{stt?:string, intent?:string},
 *          note?:string}} preset
 * @returns {import("./index.js").Provider}
 */
export function createOpenAICompatible(preset) {
  const auth = (key) => ({ Authorization: `Bearer ${key}` });

  return {
    id: preset.id,
    label: preset.label,
    sttLabel: preset.sttLabel,
    intentLabel: preset.intentLabel,
    capabilities: ["stt", "intent"].filter((c) => preset.models[c]),
    needsKey: true,
    keyUrl: preset.keyUrl,
    keyPrefix: preset.keyPrefix || "",
    note: preset.note || "",
    models: { ...preset.models },
    audioFormat: "native", // webm/ogg/mp4 straight from MediaRecorder

    async test(key, { signal } = {}) {
      if (!key) throw new ProviderError("no_key");
      const body = await requestJson(`${preset.baseUrl}/models`, {
        headers: auth(key),
        timeoutMs: 12000,
        signal,
      });
      const ids = Array.isArray(body?.data) ? body.data.map((m) => m.id) : [];
      return { ok: true, models: ids };
    },

    async transcribe(audio, { key, model, prompt, language = "hi", signal } = {}) {
      if (!key) throw new ProviderError("no_key");
      const ext = audio.type.includes("ogg") ? "ogg" : audio.type.includes("mp4") ? "mp4" : audio.type.includes("wav") ? "wav" : "webm";
      const form = new FormData();
      form.append("file", audio, `speech.${ext}`);
      form.append("model", model || preset.models.stt);
      form.append("response_format", "json");
      form.append("temperature", "0");
      if (language) form.append("language", language);
      if (prompt) form.append("prompt", prompt);

      const body = await requestJson(`${preset.baseUrl}/audio/transcriptions`, {
        method: "POST",
        headers: auth(key),
        body: form,
        timeoutMs: 25000,
        signal,
      });
      const text = typeof body?.text === "string" ? body.text.trim() : "";
      return { text };
    },

    async parseIntent(transcript, { key, model, names = [], signal, timeoutMs = 12000 } = {}) {
      if (!key) throw new ProviderError("no_key");
      const body = await requestJson(`${preset.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { ...auth(key), "Content-Type": "application/json" },
        body: JSON.stringify({
          model: model || preset.models.intent,
          temperature: 0,
          response_format: { type: "json_object" },
          ...(preset.intentParams?.(model || preset.models.intent) || {}),
          messages: [
            { role: "system", content: intentInstruction(names) },
            { role: "user", content: String(transcript).slice(0, 500) },
          ],
        }),
        timeoutMs,
        signal,
      });
      const content = body?.choices?.[0]?.message?.content;
      if (typeof content !== "string") throw new ProviderError("bad_response", "No message content");
      return parseJsonText(content);
    },
  };
}
