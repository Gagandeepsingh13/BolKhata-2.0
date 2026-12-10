/**
 * Browser speech controller, without application-managed cloud providers.
 * Browser SpeechRecognition may use a network service; offline ASR and
 * speaker verification are not implemented here yet.
 */

import { speechSupport, createRecognizer } from "../lib/speech/recognize.js";

const BROWSER = Object.freeze({ id: "browser", label: "Browser voice", audioFormat: "stream" });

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
  let session = null; // { token, engine, mode, startedAt, ready, recognizer?, timer }
  let micGranted = false;
  let checkingPermission = false;
  let permissionGeneration = 0;
  let heldDown = false;

  function engineInfo() {
    const speech = speechSupport();
    const available = speech.secure && speech.available;
    return {
      provider: BROWSER,
      fallbackFrom: null,
      available,
      reason: !speech.secure ? "insecure" : !available ? "unsupported" : null,
      settings: hooks.getSettings(),
    };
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
        setIdle();
        recognizer.abort();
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

  /* ---------- public API ---------- */

  function begin(mode) {
    if (session || checkingPermission) return false;
    const info = engineInfo();
    if (!info.available) {
      hooks.onError(info.reason || "unsupported", { engine: info.provider.id });      
      return false;
    }

    if (!micGranted) {
      // Settle permission first; the user starts the real hold afterwards.
      checkingPermission = true;
      const generation = permissionGeneration;
      ensureMicPermission().then((result) => {
        checkingPermission = false;
        if (generation !== permissionGeneration) return;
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
    startStream(t, mode);
    return true;
  }

  /** Discard the current session without submitting anything. */
  function cancel() {
    heldDown = false;
    permissionGeneration += 1;
    if (!session) return;
    const s = session;
    session = null;
    clearTimeout(s.timer);
    token += 1; // invalidate late callbacks
    try {
      s.recognizer?.abort();
    } catch {
      /* ignore */
    }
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
      } else {
        cancel(); // released before the mic opened
      }
    },
    /** Second tap in tap-to-talk: stop now and use what was heard. */
    finish() {
      if (!session) return;
      if (session.recognizer) session.recognizer.stop();
      else cancel();
    },
    /** "Try again" and tap-to-talk: listen once without holding; stops on silence. */
    retry() {
      return begin("tap");
    },
    cancel,
  };
}
