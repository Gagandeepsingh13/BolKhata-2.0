
import {
  ENROLLMENT_PHRASES,
  voiceCaptureSupport,
  beginVoiceCapture,
  finishVoiceCapture,
  cancelVoiceCapture
} from "../lib/biometrics/capture.js";

import {
  getSession
} from "../lib/auth/session.js";

export function showVoiceEnrollment(container, onContinue) {
  const actor = getSession();

  if (!actor) {
    throw new Error("Please sign in again.");
  }

  let index = 0;
  let recording = false;
  let busy = false;
  let closed = false;
  let generation = 0;

  container.innerHTML = `
    <section class="bka-card bkv-card">

      <div class="bka-brand">
        BOLKHATA 2.0
      </div>

      <h1>Register your voice</h1>

      <p class="bka-description" id="bkvUser"></p>

      <div class="bkv-orb" id="bkvOrb">
        <svg viewBox="0 0 24 24"
          width="42" height="42"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round">
          <rect x="9" y="2" width="6"
            height="13" rx="3"/>
          <path d="M5 10v2a7 7 0 0 0 14 0v-2"/>
          <path d="M12 19v3M8 22h8"/>
        </svg>
      </div>

      <div class="bkv-progress" id="bkvProgress">
        <span></span>
        <span></span>
        <span></span>
        <span></span>
        <span></span>
      </div>

      <p id="bkvCount" class="bkv-count"></p>

      <div class="bkv-phrase">
        <small>READ THIS SENTENCE</small>
        <p id="bkvPhrase"></p>
      </div>

      <div class="bkv-meter">
        <div id="bkvLevel"></div>
      </div>

      <p id="bkvStatus"
        class="bkv-status"
        role="status">
        Speak clearly in your natural voice.
      </p>

      <button type="button"
        class="bka-submit"
        id="bkvRecord">
        Start recording
      </button>

      <button type="button"
        class="bkv-secondary"
        id="bkvRetry"
        hidden>
        Restart samples
      </button>

      <button type="button"
        class="bkv-secondary"
        id="bkvSkip">
        Continue in typed-only mode
      </button>

      <p class="bkv-privacy">
        Local recording only. Audio is not uploaded
        or permanently saved. Speaker verification
        is not yet enabled.
      </p>

    </section>
  `;

  const $ = id => container.querySelector(`#${id}`);

  const record = $("bkvRecord");
  const retry = $("bkvRetry");
  const skip = $("bkvSkip");
  const status = $("bkvStatus");
  const phrase = $("bkvPhrase");
  const count = $("bkvCount");
  const level = $("bkvLevel");
  const orb = $("bkvOrb");

  $("bkvUser").textContent =
    `Voice setup for ${actor.fullName}`;

  function setStatus(message, error = false) {
    status.textContent = message;
    status.classList.toggle("bkv-error", error);
  }

  function setRecording(value) {
    recording = value;

    orb.classList.toggle("bkv-recording", value);

    record.textContent = value
      ? "Stop recording"
      : "Start recording";

    if (!value) {
      level.style.width = "0%";
    }
  }

  function render() {
    const complete =
      index >= ENROLLMENT_PHRASES.length;

    count.textContent = complete
      ? "5 of 5 samples checked"
      : `Sample ${index + 1} of 5`;

    phrase.textContent = complete
      ? "Audio quality check completed."
      : ENROLLMENT_PHRASES[index];

    container.querySelectorAll(
      "#bkvProgress span"
    ).forEach((bar, i) => {
      bar.classList.toggle("done", i < index);
      bar.classList.toggle(
        "current",
        i === index && !complete
      );
    });

    record.hidden = complete;
    retry.hidden = !complete;

    skip.textContent = complete
      ? "Continue to workspace"
      : "Continue in typed-only mode";

    if (complete) {
      setStatus(
        "All five samples passed audio quality checks. " +
        "Speaker recognition is still pending."
      );
    }
  }

  function stillCurrent(token) {
    return !closed &&
      token === generation &&
      getSession()?.id === actor.id;
  }

  function resetCapture(message) {
    generation++;
    cancelVoiceCapture();

    busy = false;

    setRecording(false);

    record.disabled = false;

    if (message) {
      setStatus(message, true);
    }
  }

  function handleVisibility() {
    if (document.hidden && (recording || busy)) {
      resetCapture(
        "Recording interrupted. Please try again."
      );
    }
  }

  document.addEventListener(
    "visibilitychange",
    handleVisibility
  );

  record.addEventListener("click", async () => {
    if (closed || busy) return;

    if (getSession()?.id !== actor.id) {
      window.location.reload();
      return;
    }

    const token = ++generation;

    busy = true;
    record.disabled = true;

    try {
      if (!recording) {
        setStatus("Opening microphone...");

        await beginVoiceCapture({
          onLevel: value => {
            if (!stillCurrent(token)) return;

            level.style.width =
              `${Math.round(
                Math.max(0, Math.min(1, value)) * 100
              )}%`;
          },

          onTimeout: () => {
            if (closed) return;

            resetCapture(
              "Recording timed out. Try again and stop within 10 seconds."
            );
          }
        });

        if (!stillCurrent(token)) return;

        setRecording(true);

        setStatus(
          "Recording... read the sentence, then press Stop."
        );

      } else {
        setRecording(false);

        setStatus("Checking audio quality...");

        const result = await finishVoiceCapture();

        if (!stillCurrent(token)) return;

        if (!result.accepted) {
          setStatus(
            result.quality.issues.join(" "),
            true
          );

          return;
        }

        index++;

        render();

        if (index < ENROLLMENT_PHRASES.length) {
          setStatus(
            "Sample accepted. Read the next sentence."
          );
        }
      }

    } catch (error) {
      if (!stillCurrent(token)) return;

      cancelVoiceCapture();

      setRecording(false);

      setStatus(
        error.message || "Microphone recording failed.",
        true
      );

    } finally {
      if (stillCurrent(token)) {
        busy = false;
        record.disabled = false;
      }
    }
  });

  retry.addEventListener("click", () => {
    resetCapture();

    index = 0;

    render();

    setStatus("Speak clearly in your natural voice.");
  });

  skip.addEventListener("click", () => {
    if (closed) return;

    closed = true;
    generation++;

    cancelVoiceCapture();

    document.removeEventListener(
      "visibilitychange",
      handleVisibility
    );

    if (getSession()?.id !== actor.id) {
      window.location.reload();
      return;
    }

    onContinue();
  });

  render();

  if (!voiceCaptureSupport().available) {
    record.disabled = true;

    setStatus(
      "Microphone recording is unavailable. " +
      "You can continue using typed transactions.",
      true
    );
  }
}
