
/* ==================================================
   BOLKHATA 2.0
   AUTHENTICATED LOCAL VOICE CAPTURE
   ================================================== */

import {
  recorderSupport,
  startRecording
} from "../speech/recorder.js";

import {
  requireSession,
  getSession,
  onSessionChange
} from "../auth/session.js";

import {
  analyzeAudio,
  decodeLocalAudio
} from "./audio-quality.js";

export const ENROLLMENT_PHRASES = Object.freeze([
  "Ramesh ko paanch sau rupaye udhaar diye.",
  "Sunil ne do sau rupaye jama kiye.",
  "Aaj ka poora hisaab batao.",
  "Mahesh ka kitna paisa baaki hai.",
  "Meri dukaan ka hisaab BolKhata mein hai."
]);

const MAX_RECORDING_MS = 10000;

let activeCapture = null;

export function voiceCaptureSupport() {
  const support = recorderSupport();

  return {
    available:
      support.available &&
      support.secure &&
      Boolean(
        globalThis.AudioContext ||
        globalThis.webkitAudioContext
      ),
    secure: support.secure,
    localOnly: true,
    speakerVerification: false
  };
}

function verifyActor(actor) {
  const current = requireSession();

  if (
    current.id !== actor.id ||
    current.userId !== actor.userId
  ) {
    throw new Error(
      "Session changed. Please sign in again."
    );
  }

  return current;
}

export function cancelVoiceCapture() {
  const capture = activeCapture;

  if (!capture) return;

  activeCapture = null;

  capture.cancelled = true;

  clearTimeout(capture.timer);

  capture.recorder?.cancel();

  capture.unsubscribe?.();
}

export async function beginVoiceCapture({
  onLevel,
  onTimeout
} = {}) {
  const actor = requireSession();

  if (!voiceCaptureSupport().available) {
    throw new Error(
      "Local microphone recording is unavailable."
    );
  }

  if (activeCapture) {
    throw new Error(
      "A recording is already in progress."
    );
  }

  const capture = {
    actor,
    recorder: null,
    timer: null,
    cancelled: false,
    stopping: false,
    unsubscribe: null
  };

  activeCapture = capture;

  capture.unsubscribe = onSessionChange(session => {
    if (
      !session ||
      session.id !== actor.id
    ) {
      if (activeCapture === capture) {
        cancelVoiceCapture();
      }
    }
  });

  try {
    const recorder = await startRecording({
      onLevel: level => {
        if (
          activeCapture === capture &&
          !capture.cancelled &&
          getSession()?.id === actor.id
        ) {
          onLevel?.(level);
        }
      }
    });

    if (
      capture.cancelled ||
      activeCapture !== capture
    ) {
      recorder.cancel();

      throw new Error("Recording cancelled.");
    }

    capture.recorder = recorder;

    verifyActor(actor);

    capture.timer = setTimeout(() => {
      if (activeCapture !== capture) return;

      cancelVoiceCapture();

      onTimeout?.();
    }, MAX_RECORDING_MS);

    return {
      started: true,
      maxDurationMs: MAX_RECORDING_MS
    };

  } catch (error) {
    if (activeCapture === capture) {
      cancelVoiceCapture();
    }

    throw error;
  }
}

export async function finishVoiceCapture() {
  const capture = activeCapture;

  if (!capture?.recorder) {
    throw new Error("No active recording.");
  }

  if (capture.stopping) {
    throw new Error(
      "Recording is already being processed."
    );
  }

  capture.stopping = true;

  clearTimeout(capture.timer);

  let audio = null;

  try {
    verifyActor(capture.actor);

    const blob = await capture.recorder.stop();

    if (capture.cancelled) {
      throw new Error("Recording cancelled.");
    }

    verifyActor(capture.actor);

    audio = await decodeLocalAudio(blob);

    verifyActor(capture.actor);

    if (capture.cancelled) {
      throw new Error("Recording cancelled.");
    }

    const quality = analyzeAudio(
      audio.samples,
      audio.sampleRate
    );

    return {
      userId: capture.actor.userId,
      accepted: quality.accepted,
      quality,
      verificationAvailable: false
    };

  } finally {
    if (audio?.samples) {
      audio.samples.fill(0);
    }

    capture.recorder?.cancel();

    capture.unsubscribe?.();

    if (activeCapture === capture) {
      activeCapture = null;
    }
  }
}

if (typeof document !== "undefined") {
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        cancelVoiceCapture();
      }
    }
  );

  window.addEventListener(
    "pagehide",
    cancelVoiceCapture
  );
}
