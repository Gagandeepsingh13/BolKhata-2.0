/**
 * Browser speech recognition wrapper. Keyless: the browser vendor handles
 * audio; this module only ever sees text.
 */

export function speechSupport() {
  if (typeof window === "undefined") {
    return { available: false, secure: false, reason: "unsupported" };
  }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const secure = window.isSecureContext !== false;
  return {
    available: Boolean(Recognition),
    secure,
    reason: !Recognition ? "unsupported" : !secure ? "insecure" : null,
  };
}

/**
 * Join the recogniser's segments into one sentence. Android Chrome in
 * continuous mode can repeat the whole text so far in each new segment, so a
 * segment that extends the previous one replaces it.
 */
export function joinSegments(segments) {
  const out = [];
  for (const raw of segments) {
    const text = String(raw ?? "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const prev = out[out.length - 1];
    if (prev && (text === prev || text.startsWith(prev + " "))) out[out.length - 1] = text;
    else out.push(text);
  }
  return out.join(" ");
}

export function createRecognizer({
  lang = "hi-IN",
  // true while the button is held: a pause must not end the sentence.
  continuous = false,
  onInterim,
  onFinal,
  onError,
  onEnd,
  onStart,
  onAudioStart,
} = {}) {
  const Recognition =
    typeof window !== "undefined" &&
    (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!Recognition) return null;

  const recognition = new Recognition();
  recognition.lang = lang;
  recognition.continuous = continuous;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalSent = false;
  let errored = false;
  let ended = false;
  let lastText = "";

  recognition.onstart = () => onStart?.();
  // Chrome needs ~0.5 s after start() before it actually hears anything.
  recognition.onaudiostart = () => onAudioStart?.();

  recognition.onresult = (event) => {
    // Chrome may split one utterance into several segments; the sentence is
    // the concatenation, and it is final only when every segment is final.
    const results = [...event.results];
    const text = joinSegments(results.map((result) => result[0]?.transcript));
    if (!text) return;
    lastText = text;
    const allFinal = results.length > 0 && results.every((result) => result.isFinal);
    // In continuous mode more speech may follow, so the caller submits from
    // onEnd (after release) instead of on the first final segment.
    if (allFinal && !continuous) {
      if (!finalSent) {
        finalSent = true;
        onFinal?.(text);
      }
    } else {
      onInterim?.(text);
    }
  };

  recognition.onerror = (event) => {
    errored = true;
    onError?.(event.error || "unknown");
  };

  recognition.onend = () => {
    if (ended) return;
    ended = true;
    // lastText lets the caller keep words Chrome showed but never finalised.
    onEnd?.({ finalSent, errored, lastText });
  };

  return {
    start() {
      try {
        recognition.start();
      } catch (err) {
        errored = true;
        onError?.("start-failed");
      }
    },
    stop() {
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
    },
    abort() {
      try {
        recognition.abort();
      } catch {
        /* already stopped */
      }
    },
    get finalSent() {
      return finalSent;
    },
  };
}
