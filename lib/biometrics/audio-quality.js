
/* ==================================================
   BOLKHATA 2.0
   LOCAL AUDIO QUALITY VALIDATION
   ================================================== */

export const AUDIO_REQUIREMENTS = Object.freeze({
  sampleRate: 16000,
  minDurationSeconds: 2,
  maxDurationSeconds: 12,
  minSpeechSeconds: 1.2,
  minRms: 0.008,
  maxClippingRatio: 0.03,
  frameDurationMs: 20,
  speechThreshold: 0.015
});

export function analyzeAudio(
  samples,
  sampleRate = 16000
) {
  if (
    !(samples instanceof Float32Array) ||
    samples.length === 0 ||
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0
  ) {
    throw new Error("Invalid audio samples.");
  }

  const durationSeconds =
    samples.length / sampleRate;

  let energy = 0;
  let peak = 0;
  let clipped = 0;

  for (const sample of samples) {
    if (!Number.isFinite(sample)) {
      throw new Error("Invalid audio data.");
    }

    const value = Math.abs(sample);

    energy += sample * sample;

    peak = Math.max(peak, value);

    if (value >= 0.98) {
      clipped++;
    }
  }

  const rms = Math.sqrt(
    energy / samples.length
  );

  const clippingRatio =
    clipped / samples.length;

  const frameSize = Math.max(
    1,
    Math.round(
      sampleRate *
      AUDIO_REQUIREMENTS.frameDurationMs / 1000
    )
  );

  let speechSamples = 0;

  for (
    let offset = 0;
    offset < samples.length;
    offset += frameSize
  ) {
    const end = Math.min(
      offset + frameSize,
      samples.length
    );

    let frameEnergy = 0;

    for (let i = offset; i < end; i++) {
      frameEnergy += samples[i] * samples[i];
    }

    const frameRms = Math.sqrt(
      frameEnergy / (end - offset)
    );

    if (
      frameRms >=
      AUDIO_REQUIREMENTS.speechThreshold
    ) {
      speechSamples += end - offset;
    }
  }

  const speechSeconds =
    speechSamples / sampleRate;

  const issues = [];

  if (
    durationSeconds <
    AUDIO_REQUIREMENTS.minDurationSeconds
  ) {
    issues.push(
      "Recording is too short. Speak for at least 2 seconds."
    );
  }

  if (
    durationSeconds >
    AUDIO_REQUIREMENTS.maxDurationSeconds
  ) {
    issues.push(
      "Recording is too long. Please try again."
    );
  }

  if (rms < AUDIO_REQUIREMENTS.minRms) {
    issues.push(
      "Voice is too quiet. Move closer to the microphone."
    );
  }

  if (
    speechSeconds <
    AUDIO_REQUIREMENTS.minSpeechSeconds
  ) {
    issues.push(
      "Not enough audible speech. Read the complete sentence."
    );
  }

  if (
    clippingRatio >
    AUDIO_REQUIREMENTS.maxClippingRatio
  ) {
    issues.push(
      "Audio is distorted. Speak slightly farther from the microphone."
    );
  }

  return {
    accepted: issues.length === 0,
    durationSeconds,
    speechSeconds,
    speechRatio: speechSeconds / durationSeconds,
    rms,
    peak,
    clippingRatio,
    issues
  };
}

export async function decodeLocalAudio(
  blob,
  targetSampleRate = 16000
) {
  if (!(blob instanceof Blob) || !blob.size) {
    throw new Error("No audio was recorded.");
  }

  const AudioCtx =
    globalThis.AudioContext ||
    globalThis.webkitAudioContext;

  if (!AudioCtx) {
    throw new Error(
      "Local audio decoding is unavailable."
    );
  }

  const context = new AudioCtx();

  try {
    const decoded = await context.decodeAudioData(
      await blob.arrayBuffer()
    );

    if (decoded.duration > 15) {
      throw new Error("Recording is too long.");
    }

    const mono = new Float32Array(
      decoded.length
    );

    for (
      let channel = 0;
      channel < decoded.numberOfChannels;
      channel++
    ) {
      const data = decoded.getChannelData(channel);

      for (let i = 0; i < data.length; i++) {
        mono[i] +=
          data[i] / decoded.numberOfChannels;
      }
    }

    if (decoded.sampleRate === targetSampleRate) {
      return {
        samples: mono,
        sampleRate: targetSampleRate
      };
    }

    const OfflineCtx =
      globalThis.OfflineAudioContext ||
      globalThis.webkitOfflineAudioContext;

    if (!OfflineCtx) {
      throw new Error(
        "Local audio resampling is unavailable."
      );
    }

    const length = Math.max(
      1,
      Math.round(
        mono.length *
        targetSampleRate /
        decoded.sampleRate
      )
    );

    const offline = new OfflineCtx(
      1,
      length,
      targetSampleRate
    );

    const buffer = offline.createBuffer(
      1,
      mono.length,
      decoded.sampleRate
    );

    buffer.copyToChannel(mono, 0);

    const source = offline.createBufferSource();

    source.buffer = buffer;

    source.connect(offline.destination);

    source.start();

    const rendered =
      await offline.startRendering();

    return {
      samples: new Float32Array(
        rendered.getChannelData(0)
      ),
      sampleRate: targetSampleRate
    };

  } finally {
    await context.close().catch(() => {});
  }
}
