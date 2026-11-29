import test from "node:test";
import assert from "node:assert/strict";

// Minimal fake browser globals for the speech wrappers.
const spoken = [];
let cancelled = 0;
class FakeUtterance {
  constructor(text) {
    this.text = text;
  }
}
class FakeRecognition {
  constructor() {
    FakeRecognition.last = this;
    this.started = false;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.onend?.();
  }
  abort() {
    this.onend?.();
  }
}

globalThis.window = {
  isSecureContext: true,
  webkitSpeechRecognition: FakeRecognition,
  SpeechSynthesisUtterance: FakeUtterance,
  speechSynthesis: {
    voices: [
      { lang: "en-US", name: "English" },
      { lang: "hi-IN", name: "Hindi India" },
    ],
    getVoices() {
      return this.voices;
    },
    cancel() {
      cancelled += 1;
    },
    speak(u) {
      spoken.push(u);
    },
    addEventListener() {},
  },
};

const { speechSupport, createRecognizer, joinSegments } = await import("../../lib/speech/recognize.js");
const { speak, hindiVoice, initVoices } = await import("../../lib/speech/speak.js");

test("recogniser: capability, hi-IN, interim results, one final", () => {
  assert.deepEqual(speechSupport(), { available: true, secure: true, reason: null });

  const finals = [];
  const interims = [];
  const r = createRecognizer({ onFinal: (t) => finals.push(t), onInterim: (t) => interims.push(t) });
  r.start();
  const rec = FakeRecognition.last;
  assert.equal(rec.lang, "hi-IN");
  assert.equal(rec.interimResults, true);
  assert.equal(rec.continuous, false);
  assert.equal(rec.started, true);

  const result = (text, isFinal) => Object.assign([{ transcript: text }], { isFinal });
  rec.onresult({ resultIndex: 0, results: [result("Ramesh ko", false)] });
  rec.onresult({ resultIndex: 0, results: [result("Ramesh ko 500 udhaar", true)] });
  rec.onresult({ resultIndex: 0, results: [result("Ramesh ko 500 udhaar", true)] });
  assert.deepEqual(interims, ["Ramesh ko"]);
  assert.deepEqual(finals, ["Ramesh ko 500 udhaar"], "a duplicate final result is not submitted twice");
});

test("held button: a pause does not submit; segments are joined once", () => {
  const finals = [];
  let ended = null;
  const r = createRecognizer({ continuous: true, onFinal: (t) => finals.push(t), onEnd: (e) => (ended = e) });
  r.start();
  const rec = FakeRecognition.last;
  assert.equal(rec.continuous, true);
  const seg = (text, isFinal) => Object.assign([{ transcript: text }], { isFinal });
  rec.onresult({ resultIndex: 0, results: [seg("रमेश को", true)] });
  rec.onresult({ resultIndex: 1, results: [seg("रमेश को", true), seg("500 उधार", true)] });
  assert.deepEqual(finals, [], "nothing is submitted while held");
  rec.onend();
  assert.equal(ended.lastText, "रमेश को 500 उधार");
  assert.equal(joinSegments(["रमेश", "रमेश को", "रमेश को 500"]), "रमेश को 500", "cumulative Android segments");
});

test("recogniser: insecure page and missing API are reported", () => {
  window.isSecureContext = false;
  assert.equal(speechSupport().reason, "insecure");
  window.isSecureContext = true;
  const saved = window.webkitSpeechRecognition;
  delete window.webkitSpeechRecognition;
  assert.equal(speechSupport().reason, "unsupported");
  assert.equal(createRecognizer(), null);
  window.webkitSpeechRecognition = saved;
});

test("speech: picks a Hindi voice, sets hi-IN, cancels before speaking", () => {
  initVoices();
  assert.equal(hindiVoice().lang, "hi-IN");
  const before = cancelled;
  assert.equal(speak("नमस्ते"), true);
  const u = spoken.at(-1);
  assert.equal(u.text, "नमस्ते");
  assert.equal(u.lang, "hi-IN");
  assert.equal(cancelled, before + 1, "a new reply interrupts the old one");
});

test("speech: silent when no Hindi voice exists, and never throws", () => {
  window.speechSynthesis.voices = [{ lang: "en-US", name: "English" }];
  initVoices();
  window.speechSynthesis.getVoices(); // refresh cache via loadVoices path
  const count = spoken.length;
  // hindiVoice re-reads voices only when the cache is empty; force a reload.
  window.speechSynthesis.voices = [{ lang: "en-GB", name: "English UK" }];
  window.speechSynthesis.onvoiceschanged?.();
  assert.equal(speak("नमस्ते"), false, "a wrong-language voice is worse than silence");
  assert.equal(spoken.length, count);
  window.speechSynthesis.speak = () => {
    throw new Error("blocked");
  };
  window.speechSynthesis.voices = [{ lang: "hi-IN", name: "Hindi" }];
  window.speechSynthesis.onvoiceschanged?.();
  assert.doesNotThrow(() => speak("नमस्ते"));
});
