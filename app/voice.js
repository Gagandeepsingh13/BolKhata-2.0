/**
 * Voice controller: one hold-to-speak gesture, two kinds of engine.
 *
 *  - "stream" engine (browser SpeechRecognition): interim text while held,
 *    final text on release. Keyless.
 *  - "record" engines (Groq / Gemini / OpenAI with the user's own key):
 *    record while held, upload on release, get text back.
 *
 * Every session has a token. Anything that arrives for an old token (a late
 * `onend` after a discarded tap, a transcription that returns after the app
 * was backgrounded) is ignored, so a session ends exactly once.
 */

import { speechSupport, createRecognizer } from "../lib/speech/recognize.js";
import { recorderSupport, startRecording, toWav } from "../lib/speech/recorder.js";
import { resolveSttProvider } from "../lib/providers/index.js";
import { transcriptionPrompt } from "../lib/providers/prompts.js";
import { ProviderError } from "../lib/providers/http.js";
import { getKey, getModel } from "../lib/settings.js";

export const MIN_PRESS_MS = 300;
export const MAX_HOLD_MS = 45000;
export const MAX_TAP_MS = 12000;
/** Keep listening this long after release so the last word is not cut. */
export const RELEASE_TAIL_MS = 600;
export const STOP_TIMEOUT_MS = 3000;

/**
 * @param {{
 *   getSettings: () => object,
 *   getNames: () => string[],
 *   getLang?: () => string,        // app language: "hi" | "en"
 *   onState: (s: "idle"|"listening"|"processing") => void,
 *   onInterim?: (text: string) => void,
 *   onLevel?: (level: number) => void,
 *   onReady?: () => void,          // the engine is now actually hearing
 *   onTranscript: (text: string, meta: {engine: string}) => void,
 *   onError: (code: string, meta?: object) => void,
 * }} hooks
 */
export function createVoiceController(hooks) {
  let token = 0;
  let session = null; // { token, engine, mode, startedAt, ready, recognizer?, recording?, timer }
  let micGranted = false;
  let checkingPermission = false;
  let heldDown = false;

  function engineInfo() {
    const settings = hooks.getSettings();
    const { provider, fallbackFrom } = resolveSttProvider(settings);
    const speech = speechSupport();
    const rec = recorderSupport();
    const secure = speech.secure && rec.secure;

    let available;
    let reason = null;
    if (!secure) {
      available = false;
      reason = "insecure";
    } else if (provider.audioFormat === "stream") {
      available = speech.available;
      if (!available) reason = "unsupported";
    } else {
      available = rec.available;
      if (!available) reason = "unsupported";
    }
    return { provider, fallbackFrom, available, reason, settings };
  }

  function setIdle() {
    if (session?.timer) clearTimeout(session.timer);
    session = null;
    hooks.onLevel?.(0);
    hooks.onState("idle");
  }

  function isCurrent(t) {
    return session && session.token === t;
  }

  /* ---------- browser (stream) engine ---------- */

  function startStream(t, mode) {
    let gotFinal = false;
    let hadError = false;
    const recognizer = createRecognizer({
      lang: hooks.getLang?.() === "en" ? "en-IN" : "hi-IN",
      continuous: mode === "hold",
      onAudioStart: () => {
        if (!isCurrent(t)) return;
        session.ready = true;
        hooks.onReady?.();
      },
      onInterim: (text) => {
        if (!isCurrent(t)) return;
        session.lastText = text;
        hooks.onInterim?.(text);
      },
      onFinal: (text) => {
        if (!isCurrent(t)) return;
        gotFinal = true;
        recognizer.abort();
        setIdle();
        hooks.onTranscript(text, { engine: "browser" });
      },
      onError: (code) => {
        if (!isCurrent(t) || code === "aborted") return;
        if (code === "no-speech" && session.lastText) return; // onEnd keeps the words
        hadError = true;
        setIdle();
        hooks.onError(code, { engine: "browser" });
      },
      onEnd: ({ lastText }) => {
        if (!isCurrent(t)) return; // discarded tap, cancel, or already finished
        const ready = session.ready;
        setIdle();
        if (gotFinal || hadError) return;
        // Chrome sometimes ends after stop() without finalising words it showed.
        if (lastText) hooks.onTranscript(lastText, { engine: "browser" });
        else hooks.onError(ready ? "no-speech" : "too-early", { engine: "browser" });
      },
    });
    if (!recognizer) {
      setIdle();
      hooks.onError("unsupported", { engine: "browser" });
      return;
    }
    session.recognizer = recognizer;
    recognizer.start();
    session.timer = setTimeout(() => isCurrent(t) && recognizer.stop(), mode === "tap" ? MAX_TAP_MS : MAX_HOLD_MS);
  }

  /**
   * Make sure the microphone permission is settled *before* a hold starts.
   * Otherwise the browser's permission prompt opens while the button is held,
   * the user lets go to click Allow, and the turn ends as "nothing heard".
   * @returns {Promise<"granted"|"prompted"|"denied">}
   */
  async function ensureMicPermission() {
    if (micGranted) return "granted";
    let state = "prompt";
    try {
      const status = await navigator.permissions?.query({ name: "microphone" });
      if (status) state = status.state;
    } catch {
      /* Permissions API missing (Safari/Firefox): fall through to asking */
    }
    if (state === "granted") {
      micGranted = true;
      return "granted";
    }
    if (state === "denied") return "denied";
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      micGranted = true;
      return "prompted";
    } catch (err) {
      return err?.name === "NotFoundError" ? "nomic" : "denied";
    }
  }

  /* ---------- cloud (record) engines ---------- */

  async function startRecord(t, mode, info) {
    let recording;
    try {
      recording = await startRecording({
        onLevel: (level) => isCurrent(t) && hooks.onLevel?.(level),
        onSilence: mode === "tap" ? () => isCurrent(t) && finishRecord(t, info) : undefined,
      });
    } catch (err) {
      if (!isCurrent(t)) return;
      setIdle();
      const name = err?.name || "";
      hooks.onError(
        name === "NotAllowedError" || name === "SecurityError"
          ? "not-allowed"
          : name === "NotFoundError" || name === "OverconstrainedError"
            ? "audio-capture"
            : "start-failed",
        { engine: info.provider.id }
      );
      return;
    }
    if (!isCurrent(t)) {
      // Released (or backgrounded) while the permission prompt was open.
      recording.cancel();
      return;
    }
    session.recording = recording;
    session.ready = true;
    hooks.onReady?.();
    session.timer = setTimeout(() => finishRecord(t, info), mode === "tap" ? MAX_TAP_MS : MAX_HOLD_MS);
  }

  async function finishRecord(t, info) {
    if (!isCurrent(t) || !session.recording || session.uploading) return;
    session.uploading = true;
    clearTimeout(session.timer);
    hooks.onLevel?.(0);
    hooks.onState("processing");

    const { provider, settings } = info;
    try {
      const raw = await session.recording.stop();
      if (!isCurrent(t)) return;
      if (raw.size < 1200) {
        setIdle();
        hooks.onError("no-speech", { engine: provider.id });
        return;
      }
      const audio = provider.audioFormat === "wav" ? await toWav(raw) : raw;
      if (!isCurrent(t)) return;
      const { text } = await provider.transcribe(audio, {
        key: getKey(settings, provider.id),
        model: getModel(settings, provider, "stt"),
        prompt: transcriptionPrompt(hooks.getNames()),
        language: hooks.getLang?.() === "en" ? "en" : "hi",
      });
      if (!isCurrent(t)) return;
      setIdle();
      if (!text) hooks.onError("no-speech", { engine: provider.id });
      else hooks.onTranscript(text, { engine: provider.id });
    } catch (err) {
      if (!isCurrent(t)) return;
      setIdle();
      if (err instanceof ProviderError) {
        hooks.onError("provider", { engine: provider.id, provider, code: err.code, detail: err.detail });
      } else {
        hooks.onError("provider", { engine: provider.id, provider, code: "bad_response", detail: String(err?.message || err) });
      }
    }
  }

  /* ---------- public API ---------- */

  function begin(mode) {
    if (session || checkingPermission) return false;
    const info = engineInfo();
    if (!info.available) {
      hooks.onError(info.reason || "unsupported", { engine: info.provider.id });
      return false;
    }

    if (info.provider.audioFormat === "stream" && !micGranted) {
      // Settle permission first; the user starts the real hold afterwards.
      checkingPermission = true;
      ensureMicPermission().then((result) => {
        checkingPermission = false;
        if (result === "granted") {
          // Already allowed (e.g. on a previous visit): start right away if still held.
          if (heldDown || mode === "tap") begin(mode);
        } else if (result === "prompted") {
          hooks.onError("mic-ready", { engine: info.provider.id });
        } else if (result === "nomic") {
          hooks.onError("audio-capture", { engine: info.provider.id });
        } else {
          hooks.onError("not-allowed", { engine: info.provider.id });
        }
      });
      return true;
    }

    token += 1;
    const t = token;
    session = { token: t, engine: info.provider.id, mode, startedAt: Date.now(), timer: null, ready: false };
    hooks.onState("listening");
    if (info.provider.audioFormat === "stream") startStream(t, mode);
    else startRecord(t, mode, info);
    return true;
  }

  /** Discard the current session without submitting anything. */
  function cancel() {
    if (!session) return;
    const s = session;
    token += 1; // invalidate late callbacks
    try {
      s.recognizer?.abort();
    } catch {
      /* ignore */
    }
    s.recording?.cancel();
    setIdle();
  }

  return {
    engineInfo,
    get active() {
      return Boolean(session);
    },
    /** pointerdown on the mic. */
    press() {
      heldDown = true;
      return begin("hold");
    },
    /** pointerup anywhere. */
    release() {
      heldDown = false;
      if (!session || session.mode !== "hold" || session.releasing) return;
      const t = session.token;
      if (Date.now() - session.startedAt < MIN_PRESS_MS) {
        cancel(); // accidental tap: discarded silently
        return;
      }
      if (session.recognizer) {
        if (!session.ready) {
          // Let go before the browser was even listening: explain, don't blame the user's voice.
          cancel();
          hooks.onError("too-early", { engine: "browser" });
          return;
        }
        session.releasing = true;
        clearTimeout(session.timer);
        const recognizer = session.recognizer;
        setTimeout(() => {
          if (!isCurrent(t)) return;
          recognizer.stop();
          // If the browser never reports the end, force it so words are not stuck.
          setTimeout(() => isCurrent(t) && recognizer.abort(), STOP_TIMEOUT_MS);
        }, RELEASE_TAIL_MS);
      } else if (session.recording) {
        session.releasing = true;
        setTimeout(() => finishRecord(t, engineInfo()), RELEASE_TAIL_MS / 2);
      } else {
        cancel(); // released before the mic opened
      }
    },
    /** Second tap in tap-to-talk: stop now and use what was heard. */
    finish() {
      if (!session) return;
      if (session.recognizer) session.recognizer.stop();
      else if (session.recording) finishRecord(session.token, engineInfo());
      else cancel();
    },
    /** "Try again" and tap-to-talk: listen once without holding; stops on silence. */
    retry() {
      return begin("tap");
    },
    cancel,
  };
}
