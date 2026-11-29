/**
 * Speech synthesis as a fire-and-forget enhancement.
 * Silence is better than a wrong-language announcement, so nothing is spoken
 * unless a Hindi-capable voice exists.
 */

let cachedVoices = [];
let hooked = false;

export function synthesisSupport() {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance === "function"
  );
}

function loadVoices() {
  if (!synthesisSupport()) return [];
  try {
    cachedVoices = window.speechSynthesis.getVoices() || [];
  } catch {
    cachedVoices = [];
  }
  return cachedVoices;
}

export function initVoices() {
  if (!synthesisSupport()) return;
  loadVoices();
  if (hooked) return;
  hooked = true;
  try {
    window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
    window.speechSynthesis.onvoiceschanged = loadVoices;
  } catch {
    /* older browsers */
  }
}

export function hindiVoice() {
  const voices = cachedVoices.length ? cachedVoices : loadVoices();
  return (
    voices.find((voice) => /^hi([-_]|$)/i.test(voice.lang || "")) ||
    voices.find((voice) => /hindi/i.test(voice.name || "")) ||
    null
  );
}

/** An English voice, Indian English first. */
export function englishVoice() {
  const voices = cachedVoices.length ? cachedVoices : loadVoices();
  return (
    voices.find((voice) => /^en[-_]IN/i.test(voice.lang || "")) ||
    voices.find((voice) => /^en([-_]|$)/i.test(voice.lang || "")) ||
    null
  );
}

export function canSpeakHindi() {
  return Boolean(hindiVoice());
}

/**
 * Returns true when an utterance was actually queued. `onEnd` fires when it
 * finishes or fails — callers must not start listening before that, or the
 * microphone hears the app's own question.
 */
export function speak(text, { rate = 0.95, lang = "hi", onEnd } = {}) {
  if (!synthesisSupport() || !text) return false;
  // Silence is better than a wrong-language announcement.
  const voice = lang === "en" ? englishVoice() : hindiVoice();
  if (!voice) return false;

  try {
    window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }

  try {
    const utterance = new window.SpeechSynthesisUtterance(String(text));
    utterance.lang = voice.lang || (lang === "en" ? "en-IN" : "hi-IN");
    utterance.voice = voice;
    utterance.rate = rate;
    utterance.pitch = 1;
    if (onEnd) utterance.onend = utterance.onerror = () => onEnd();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function cancelSpeech() {
  if (!synthesisSupport()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
}
