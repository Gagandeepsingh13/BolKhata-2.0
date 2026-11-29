/**
 * Microphone recorder for cloud speech engines (bring-your-own key).
 *
 * The browser engine streams audio to the browser vendor itself; cloud
 * engines need the audio as a Blob. Audio exists only in memory for the
 * length of one turn: it is never stored, and it is sent only to the
 * provider the shopkeeper selected in Settings.
 */

const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];

export function recorderSupport() {
  const ok =
    typeof window !== "undefined" &&
    typeof window.MediaRecorder === "function" &&
    Boolean(navigator.mediaDevices?.getUserMedia);
  return { available: ok, secure: typeof window !== "undefined" && window.isSecureContext !== false };
}

function pickMime() {
  for (const type of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      /* keep looking */
    }
  }
  return "";
}

/**
 * @param {{onLevel?:(level:number)=>void, onSilence?:()=>void,
 *          silenceMs?:number}} [opts]
 *   onSilence fires once after speech was heard and then `silenceMs` of quiet
 *   (used by tap-to-retry, where there is no button release).
 */
export async function startRecording({ onLevel, onSilence, silenceMs = 1300 } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });

  const mimeType = pickMime();
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size) chunks.push(event.data);
  };

  // Level meter + silence detection.
  let ctx = null;
  let raf = 0;
  let heardSpeech = false;
  let quietSince = 0;
  let silenceSent = false;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    ctx = new AudioCtx();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);
    const tick = () => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) {
        const x = (v - 128) / 128;
        sum += x * x;
      }
      const level = Math.min(1, Math.sqrt(sum / buf.length) * 4);
      onLevel?.(level);
      const now = performance.now();
      if (level > 0.12) {
        heardSpeech = true;
        quietSince = 0;
      } else if (heardSpeech) {
        quietSince ||= now;
        if (!silenceSent && onSilence && now - quietSince > silenceMs) {
          silenceSent = true;
          onSilence();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  } catch {
    /* metering is optional */
  }

  const startedAt = Date.now();
  recorder.start(250);

  function cleanup() {
    cancelAnimationFrame(raf);
    stream.getTracks().forEach((track) => track.stop());
    try {
      ctx?.close();
    } catch {
      /* ignore */
    }
  }

  return {
    get durationMs() {
      return Date.now() - startedAt;
    },
    /** Stop and return the recording. */
    stop() {
      return new Promise((resolve) => {
        if (recorder.state === "inactive") {
          cleanup();
          resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" }));
          return;
        }
        recorder.onstop = () => {
          cleanup();
          resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" }));
        };
        try {
          recorder.stop();
        } catch {
          cleanup();
          resolve(new Blob(chunks, { type: mimeType || "audio/webm" }));
        }
      });
    },
    /** Stop and throw the audio away. */
    cancel() {
      try {
        recorder.onstop = null;
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        /* ignore */
      }
      chunks.length = 0;
      cleanup();
    },
  };
}

/**
 * Convert any decodable recording to 16 kHz mono 16-bit WAV — the format
 * every speech API accepts (Gemini does not document webm).
 */
export async function toWav(blob, sampleRate = 16000) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioCtx();
  let decoded;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    try {
      ctx.close();
    } catch {
      /* ignore */
    }
  }

  // Downmix to mono.
  const mono = new Float32Array(decoded.length);
  for (let c = 0; c < decoded.numberOfChannels; c += 1) {
    const data = decoded.getChannelData(c);
    for (let i = 0; i < data.length; i += 1) mono[i] += data[i] / decoded.numberOfChannels;
  }

  // Linear resample.
  const ratio = decoded.sampleRate / sampleRate;
  const length = Math.floor(mono.length / ratio);
  const pcm = new Int16Array(length);
  for (let i = 0; i < length; i += 1) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, mono.length - 1);
    const v = mono[i0] + (mono[i1] - mono[i0]) * (pos - i0);
    pcm[i] = Math.max(-1, Math.min(1, v)) * 0x7fff;
  }

  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset, s) => [...s].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + pcm.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, pcm.length * 2, true);
  new Int16Array(buffer, 44).set(pcm);
  return new Blob([buffer], { type: "audio/wav" });
}
