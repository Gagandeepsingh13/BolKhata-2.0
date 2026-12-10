package com.bolkhata.app;

import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@CapacitorPlugin(name = "NativeSpeech")
public class NativeSpeechPlugin extends Plugin {

    private TextToSpeech tts;
    private boolean ready = false;

    private PluginCall activeCall;
    private String activeId;

    @Override
    public void load() {
        getActivity().runOnUiThread(() -> {
            tts = new TextToSpeech(getContext(), status -> {
                getActivity().runOnUiThread(() -> {
                    ready = status == TextToSpeech.SUCCESS;

                    if (!ready || tts == null) {
                        return;
                    }

                    tts.setOnUtteranceProgressListener(
                        new UtteranceProgressListener() {

                            @Override
                            public void onStart(String id) {
                            }

                            @Override
                            public void onDone(String id) {
                                complete(id, true);
                            }

                            @Override
                            public void onError(String id) {
                                complete(id, false);
                            }

                            @Override
                            public void onStop(
                                String id,
                                boolean interrupted
                            ) {
                                complete(id, false);
                            }
                        }
                    );
                });
            });
        });
    }

    private Voice findOfflineVoice(String language) {

        if (!ready || tts == null) {
            return null;
        }

        Set<Voice> voices = tts.getVoices();

        if (voices == null) {
            return null;
        }

        Voice fallback = null;

        for (Voice voice : voices) {

            if (voice.isNetworkConnectionRequired()) {
                continue;
            }

            if (voice.getFeatures() != null &&
                voice.getFeatures().contains(
                    TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED
                )) {
                continue;
            }

            Locale locale = voice.getLocale();

            if (!locale.getLanguage().equals(language)) {
                continue;
            }

            if ("IN".equals(locale.getCountry())) {
                return voice;
            }

            if (fallback == null) {
                fallback = voice;
            }
        }

        return fallback;
    }

    private void finishActive(boolean spoken) {

        PluginCall call = activeCall;

        activeCall = null;
        activeId = null;

        if (call != null) {
            JSObject result = new JSObject();
            result.put("spoken", spoken);
            call.resolve(result);
        }
    }

    private void complete(String id, boolean spoken) {

        getActivity().runOnUiThread(() -> {

            if (id != null && id.equals(activeId)) {
                finishActive(spoken);
            }
        });
    }

    @PluginMethod
    public void status(PluginCall call) {

        getActivity().runOnUiThread(() -> {

            JSObject result = new JSObject();

            result.put("ready", ready);
            result.put(
                "hindi",
                findOfflineVoice("hi") != null
            );
            result.put(
                "english",
                findOfflineVoice("en") != null
            );

            call.resolve(result);
        });
    }

    @PluginMethod
    public void speak(PluginCall call) {

        String text = call.getString("text", "");
        String lang = call.getString("lang", "hi");
        Double rate = call.getDouble("rate", 0.95);

        getActivity().runOnUiThread(() -> {

            if (!ready || tts == null) {
                call.reject("Android TTS is not ready.");
                return;
            }

            if (text.trim().isEmpty()) {
                call.reject("Speech text is empty.");
                return;
            }

            String language =
                "en".equals(lang) ? "en" : "hi";

            Voice voice = findOfflineVoice(language);

            if (voice == null) {
                call.reject(
                    "Offline voice data is unavailable: "
                    + language
                );
                return;
            }

            finishActive(false);
            tts.stop();

            if (tts.setVoice(voice) == TextToSpeech.ERROR) {
                call.reject("Unable to select offline voice.");
                return;
            }

            tts.setSpeechRate(
                (float) Math.max(
                    0.5,
                    Math.min(2.0, rate)
                )
            );

            tts.setPitch(1.0f);

            activeId = UUID.randomUUID().toString();
            activeCall = call;

            int result = tts.speak(
                text,
                TextToSpeech.QUEUE_FLUSH,
                null,
                activeId
            );

            if (result == TextToSpeech.ERROR) {
                finishActive(false);
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {

        getActivity().runOnUiThread(() -> {

            finishActive(false);

            if (tts != null) {
                tts.stop();
            }

            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {

        finishActive(false);

        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }

        ready = false;

        super.handleOnDestroy();
    }
}

