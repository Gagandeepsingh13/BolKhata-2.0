
package com.bolkhata.app;

import android.content.Context;

import com.k2fsa.sherpa.onnx.FeatureConfig;
import com.k2fsa.sherpa.onnx.OfflineModelConfig;
import com.k2fsa.sherpa.onnx.OfflineRecognizer;
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig;
import com.k2fsa.sherpa.onnx.OfflineRecognizerResult;
import com.k2fsa.sherpa.onnx.OfflineStream;
import com.k2fsa.sherpa.onnx.OfflineWhisperModelConfig;

public final class OfflineVoiceEngine {

    public static final int SAMPLE_RATE = 16000;

    private static final String MODEL_PATH =
        "models/whisper/";

    private final Context context;

    private OfflineRecognizer recognizer;

    private String activeLanguage = "";

    public OfflineVoiceEngine(Context context) {
        this.context = context.getApplicationContext();
    }

    private String normalizeLanguage(String language) {

        if (language == null) {
            return "";
        }

        switch (language.toLowerCase()) {

            case "hi":
            case "hi-in":
                return "hi";

            case "en":
            case "en-in":
                return "en";

            case "kn":
            case "kn-in":
                return "kn";

            default:
                return "";
        }
    }

    public synchronized void initialize(String language) {

        String selected = normalizeLanguage(language);

        if (
            recognizer != null &&
            activeLanguage.equals(selected)
        ) {
            return;
        }

        release();

        FeatureConfig features = new FeatureConfig();

        features.setSampleRate(SAMPLE_RATE);
        features.setFeatureDim(80);
        features.setDither(0.0f);

        OfflineWhisperModelConfig whisper =
            new OfflineWhisperModelConfig();

        whisper.setEncoder(
            MODEL_PATH + "tiny-encoder.int8.onnx"
        );

        whisper.setDecoder(
            MODEL_PATH + "tiny-decoder.int8.onnx"
        );

        whisper.setLanguage(selected);
        whisper.setTask("transcribe");

        OfflineModelConfig model =
            new OfflineModelConfig();

        model.setWhisper(whisper);

        model.setTokens(
            MODEL_PATH + "tiny-tokens.txt"
        );

        model.setNumThreads(2);
        model.setProvider("cpu");
        model.setDebug(false);
        model.setModelType("whisper");

        OfflineRecognizerConfig config =
            new OfflineRecognizerConfig();

        config.setFeatConfig(features);
        config.setModelConfig(model);
        config.setDecodingMethod("greedy_search");

        recognizer = new OfflineRecognizer(
            context.getAssets(),
            config
        );

        activeLanguage = selected;
    }

    public synchronized String transcribe(
        float[] samples,
        String language
    ) {

        if (
            samples == null ||
            samples.length < SAMPLE_RATE / 2
        ) {
            throw new IllegalArgumentException(
                "Recording is too short."
            );
        }

        if (samples.length > SAMPLE_RATE * 30) {
            throw new IllegalArgumentException(
                "Recording exceeds 30 seconds."
            );
        }

        double energy = 0;

        for (float sample : samples) {

            if (!Float.isFinite(sample)) {
                throw new IllegalArgumentException(
                    "Invalid audio sample."
                );
            }

            energy += sample * sample;
        }

        double rms = Math.sqrt(
            energy / samples.length
        );

        if (rms < 0.003) {
            throw new IllegalArgumentException(
                "No clear speech detected."
            );
        }

        initialize(language);

        OfflineStream stream =
            recognizer.createStream();

        try {

            stream.acceptWaveform(
                samples,
                SAMPLE_RATE
            );

            recognizer.decode(stream);

            OfflineRecognizerResult result =
                recognizer.getResult(stream);

            String text = result.getText();

            return text == null
                ? ""
                : text.trim();

        } finally {

            stream.release();
        }
    }

    public synchronized void release() {

        if (recognizer != null) {

            recognizer.release();

            recognizer = null;
        }

        activeLanguage = "";
    }
}

