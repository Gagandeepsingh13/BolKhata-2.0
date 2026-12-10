/**
 * BolKhata hybrid speech output.
 *
 * Android: Native offline Text-to-Speech.
 * Browser: Web Speech Synthesis.
 *
 * No cloud API or API key.
 */

let cachedVoices = [];
let hooked = false;
let speechGeneration = 0;

let nativeStatus = {
  ready: false,
  hindi: false,
  english: false
};

function isAndroid() {
  return (
    typeof window !== "undefined" &&
    window.Capacitor?.getPlatform?.() === "android"
  );
}

function nativePlugin() {
  return window.Capacitor?.Plugins?.NativeSpeech;
}

function browserSupport() {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance === "function"
  );
}

export function synthesisSupport() {
  if (isAndroid()) {
    return Boolean(nativePlugin());
  }

  return browserSupport();
}

function loadVoices() {
  if (!browserSupport()) return [];

  try {
    cachedVoices =
      window.speechSynthesis.getVoices() || [];
  } catch {
    cachedVoices = [];
  }

  return cachedVoices;
}

async function refreshNativeStatus(attempt = 0) {
  try {
    const plugin = nativePlugin();

    if (!plugin) return;

    nativeStatus = await plugin.status();

    if (!nativeStatus.ready && attempt < 10) {
      setTimeout(
        () => refreshNativeStatus(attempt + 1),
        500
      );
    }
  } catch (error) {
    console.warn("Native TTS status:", error);
  }
}

export function initVoices() {

  if (isAndroid()) {
    refreshNativeStatus();
    return;
  }

  if (!browserSupport()) return;

  loadVoices();

  if (hooked) return;

  hooked = true;

  try {
    window.speechSynthesis.addEventListener?.(
      "voiceschanged",
      loadVoices
    );

    window.speechSynthesis.onvoiceschanged =
      loadVoices;

  } catch {
    // Older browser.
  }
}

export function hindiVoice() {

  if (isAndroid()) {
    return nativeStatus.hindi
      ? { lang: "hi-IN", name: "Android Hindi" }
      : null;
  }

  const voices = cachedVoices.length
    ? cachedVoices
    : loadVoices();

  return (
    voices.find(
      voice => /^hi([-_]|$)/i.test(voice.lang || "")
    ) ||
    voices.find(
      voice => /hindi/i.test(voice.name || "")
    ) ||
    null
  );
}

export function englishVoice() {

  if (isAndroid()) {
    return nativeStatus.english
      ? { lang: "en-IN", name: "Android English" }
      : null;
  }

  const voices = cachedVoices.length
    ? cachedVoices
    : loadVoices();

  return (
    voices.find(
      voice => /^en[-_]IN/i.test(voice.lang || "")
    ) ||
    voices.find(
      voice => /^en([-_]|$)/i.test(voice.lang || "")
    ) ||
    null
  );
}

export function canSpeakHindi() {
  return Boolean(hindiVoice());
}

export function speak(
  text,
  { rate = 0.95, lang = "hi", onEnd } = {}
) {

  if (!text) return false;

  const generation = ++speechGeneration;

  let finished = false;

  const complete = () => {

    if (
      finished ||
      generation !== speechGeneration
    ) {
      return;
    }

    finished = true;

    if (typeof onEnd === "function") {
      onEnd();
    }
  };

  // Android native speech.
  if (isAndroid()) {

    const plugin = nativePlugin();

    if (!plugin) {
      console.warn("NativeSpeech plugin unavailable");
      return false;
    }

    plugin.speak({
      text: String(text),
      lang: lang === "en" ? "en" : "hi",
      rate
    })
      .then(complete)
      .catch(error => {
        console.warn("Android speech failed:", error);
        complete();
      });

    return true;
  }

  // Desktop browser speech.
  if (!browserSupport()) return false;

  const voice = lang === "en"
    ? englishVoice()
    : hindiVoice();

  if (!voice) return false;

  try {
    window.speechSynthesis.cancel();

    const utterance =
      new window.SpeechSynthesisUtterance(
        String(text)
      );

    utterance.lang =
      voice.lang ||
      (lang === "en" ? "en-IN" : "hi-IN");

    utterance.voice = voice;
    utterance.rate = rate;
    utterance.pitch = 1;

    utterance.onend = complete;
    utterance.onerror = complete;

    window.speechSynthesis.speak(utterance);

    return true;

  } catch (error) {

    console.warn("Browser speech failed:", error);

    return false;
  }
}

export function cancelSpeech() {

  speechGeneration += 1;

  if (isAndroid()) {

    const plugin = nativePlugin();

    if (plugin) {
      plugin.stop().catch(error => {
        console.warn("Native TTS stop:", error);
      });
    }

    return;
  }

  if (!browserSupport()) return;

  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore cancellation errors.
  }
}