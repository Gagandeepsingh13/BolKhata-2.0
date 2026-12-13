
package com.bolkhata.app;

import android.Manifest;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;

import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
    name = "OfflineVoice",
    permissions = {
        @Permission(
            alias = "microphone",
            strings = {
                Manifest.permission.RECORD_AUDIO
            }
        )
    }
)
public class OfflineVoicePlugin extends Plugin {

    private static final int RATE = 16000;

    private final ExecutorService worker =
        Executors.newSingleThreadExecutor();

    private final AtomicBoolean busy =
        new AtomicBoolean(false);

    private volatile boolean stopRequested = false;

    private volatile boolean cancelled = false;

    private OfflineVoiceEngine engine;

    @Override
    public void load() {

        engine = new OfflineVoiceEngine(
            getContext()
        );
    }

    @PluginMethod
    public void status(PluginCall call) {

        JSObject result = new JSObject();

        result.put("available", true);
        result.put("offline", true);
        result.put("engine", "Whisper Tiny INT8");
        result.put("busy", busy.get());

        result.put(
            "speakerVerification",
            false
        );

        call.resolve(result);
    }

    @PluginMethod
    public void recognize(PluginCall call) {

        if (
            getPermissionState("microphone") !=
            PermissionState.GRANTED
        ) {

            requestPermissionForAlias(
                "microphone",
                call,
                "microphoneResult"
            );

            return;
        }

        beginRecognition(call);
    }

    @PermissionCallback
    private void microphoneResult(
        PluginCall call
    ) {

        if (
            getPermissionState("microphone") ==
            PermissionState.GRANTED
        ) {

            beginRecognition(call);

        } else {

            call.reject(
                "Microphone permission denied."
            );
        }
    }

    private void beginRecognition(
        PluginCall call
    ) {

        if (!busy.compareAndSet(false, true)) {

            call.reject(
                "Voice recognition is already running."
            );

            return;
        }

        stopRequested = false;
        cancelled = false;

        String language =
            call.getString("language", "auto");

        int seconds = Math.max(
            2,
            Math.min(
                15,
                call.getInt("seconds", 8)
            )
        );

        worker.execute(() -> {

            AudioRecord recorder = null;

            float[] samples =
                new float[RATE * seconds];

            short[] buffer = new short[1024];

            int count = 0;

            try {

                int minimum =
                    AudioRecord.getMinBufferSize(
                        RATE,
                        AudioFormat.CHANNEL_IN_MONO,
                        AudioFormat.ENCODING_PCM_16BIT
                    );

                if (minimum <= 0) {

                    throw new IllegalStateException(
                        "Microphone format unavailable."
                    );
                }

                recorder = new AudioRecord(
                    MediaRecorder.AudioSource.MIC,
                    RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    Math.max(minimum, 4096)
                );

                if (
                    recorder.getState() !=
                    AudioRecord.STATE_INITIALIZED
                ) {

                    throw new IllegalStateException(
                        "Microphone initialization failed."
                    );
                }

                if (cancelled || stopRequested) {
                    throw new IllegalStateException(
                        "Recording cancelled."
                    );
                }

                recorder.startRecording();

                JSObject listening = new JSObject();

                listening.put("state", "listening");

                notifyListeners(
                    "voiceState",
                    listening
                );

                while (
                    !stopRequested &&
                    !cancelled &&
                    count < samples.length
                ) {

                    int read = recorder.read(
                        buffer,
                        0,
                        Math.min(
                            buffer.length,
                            samples.length - count
                        )
                    );

                    if (read < 0) {

                        throw new IllegalStateException(
                            "Microphone read failed."
                        );
                    }

                    double energy = 0;

                    for (int i = 0; i < read; i++) {

                        float value =
                            buffer[i] / 32768.0f;

                        samples[count++] = value;

                        energy += value * value;
                    }

                    if (read > 0) {

                        JSObject level = new JSObject();

                        level.put(
                            "level",
                            Math.min(
                                1.0,
                                Math.sqrt(energy / read) * 4
                            )
                        );

                        notifyListeners(
                            "voiceLevel",
                            level
                        );
                    }
                }

                recorder.stop();
                recorder.release();
                recorder = null;

                if (cancelled) {

                    call.reject("Recording cancelled.");

                    return;
                }

                JSObject processing = new JSObject();

                processing.put(
                    "state",
                    "processing"
                );

                notifyListeners(
                    "voiceState",
                    processing
                );

                float[] audio =
                    Arrays.copyOf(samples, count);

                String text;

                try {

                    text = engine.transcribe(
                        audio,
                        language
                    );

                } finally {

                    Arrays.fill(audio, 0.0f);
                }

                if (cancelled) {

                    call.reject("Recognition cancelled.");

                    return;
                }

                if (text.isEmpty()) {

                    call.reject(
                        "No speech recognized. Please retry."
                    );

                    return;
                }

                JSObject result = new JSObject();

                result.put("text", text);
                result.put("offline", true);

                result.put(
                    "speakerVerified",
                    false
                );

                result.put(
                    "duration",
                    count / (double) RATE
                );

                call.resolve(result);

            } catch (Exception | LinkageError error) {

                call.reject(
                    "Offline voice error: " +
                    error.getMessage()
                );

            } finally {

                if (recorder != null) {

                    try {
                        recorder.stop();
                    } catch (Exception ignored) {}

                    recorder.release();
                }

                Arrays.fill(samples, 0.0f);
                Arrays.fill(buffer, (short) 0);

                busy.set(false);

                JSObject idle = new JSObject();

                idle.put("state", "idle");

                notifyListeners(
                    "voiceState",
                    idle
                );
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {

        stopRequested = true;

        call.resolve();
    }

    @PluginMethod
    public void cancel(PluginCall call) {

        cancelled = true;
        stopRequested = true;

        call.resolve();
    }

    @Override
    protected void handleOnPause() {

        cancelled = true;
        stopRequested = true;

        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {

        cancelled = true;
        stopRequested = true;

        worker.execute(() -> {

            if (engine != null) {
                engine.release();
            }
        });

        worker.shutdown();

        super.handleOnDestroy();
    }
}

