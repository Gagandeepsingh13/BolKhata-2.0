
import test from "node:test";
import assert from "node:assert/strict";

import {
  analyzeAudio
} from "../../lib/biometrics/audio-quality.js";

const SAMPLE_RATE = 16000;

function makeSignal(seconds, amplitude = 0.1) {
  const samples = new Float32Array(
    Math.round(seconds * SAMPLE_RATE)
  );

  for (let i = 0; i < samples.length; i++) {
    samples[i] =
      amplitude *
      Math.sin(
        2 * Math.PI * 180 * i / SAMPLE_RATE
      );
  }

  return samples;
}

test("accepts sufficiently audible test signal", () => {
  const result = analyzeAudio(makeSignal(4));

  assert.equal(result.accepted, true);
  assert.equal(result.durationSeconds, 4);
});

test("rejects complete silence", () => {
  const samples = new Float32Array(
    SAMPLE_RATE * 4
  );

  const result = analyzeAudio(samples);

  assert.equal(result.accepted, false);
  assert.equal(result.speechSeconds, 0);
});

test("rejects short recording", () => {
  const result = analyzeAudio(makeSignal(0.5));

  assert.equal(result.accepted, false);
});

test("rejects excessively long recording", () => {
  const result = analyzeAudio(makeSignal(15));

  assert.equal(result.accepted, false);
});

test("rejects quiet recording", () => {
  const result = analyzeAudio(
    makeSignal(4, 0.001)
  );

  assert.equal(result.accepted, false);
});

test("rejects heavily clipped recording", () => {
  const samples = new Float32Array(
    SAMPLE_RATE * 4
  ).fill(1);

  const result = analyzeAudio(samples);

  assert.equal(result.accepted, false);
  assert.equal(result.clippingRatio, 1);
});

test("rejects insufficient audible duration", () => {
  const samples = new Float32Array(
    SAMPLE_RATE * 4
  );

  samples.set(makeSignal(0.5));

  const result = analyzeAudio(samples);

  assert.equal(result.accepted, false);
});

test("rejects empty audio", () => {
  assert.throws(() => {
    analyzeAudio(new Float32Array(0));
  });
});

test("rejects invalid sample values", () => {
  const samples = new Float32Array([NaN]);

  assert.throws(() => {
    analyzeAudio(samples);
  });
});
