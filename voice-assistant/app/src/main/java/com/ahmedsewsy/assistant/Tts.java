package com.ahmedsewsy.assistant;

import android.content.Context;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;

import java.util.Locale;

/** Speaks the replies in Egyptian Arabic. */
public class Tts {

    private static final String TAG = "Tts";

    public interface Listener {
        void onReady(boolean arabicAvailable);
    }

    private final Context context;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private TextToSpeech tts;
    private boolean ready;
    private boolean arabicAvailable;
    private Runnable onDone;
    private long counter;

    public Tts(Context context, Listener listener) {
        this.context = context.getApplicationContext();
        this.listener = listener;
    }

    public void init() {
        tts = new TextToSpeech(context, new TextToSpeech.OnInitListener() {
            @Override
            public void onInit(int status) {
                if (status != TextToSpeech.SUCCESS || tts == null) {
                    Log.w(TAG, "tts init failed: " + status);
                    ready = false;
                    listener.onReady(false);
                    return;
                }
                int res = tts.setLanguage(new Locale("ar", "EG"));
                arabicAvailable = res != TextToSpeech.LANG_MISSING_DATA
                        && res != TextToSpeech.LANG_NOT_SUPPORTED;
                if (!arabicAvailable) {
                    int res2 = tts.setLanguage(new Locale("ar"));
                    arabicAvailable = res2 != TextToSpeech.LANG_MISSING_DATA
                            && res2 != TextToSpeech.LANG_NOT_SUPPORTED;
                }
                tts.setSpeechRate(0.98f);
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String utteranceId) {
                    }

                    @Override
                    public void onDone(String utteranceId) {
                        fireDone();
                    }

                    @Override
                    public void onError(String utteranceId) {
                        fireDone();
                    }
                });
                ready = true;
                Log.i(TAG, "tts ready, arabic=" + arabicAvailable);
                listener.onReady(arabicAvailable);
            }
        });
    }

    public boolean isReady() {
        return ready;
    }

    public boolean isArabicAvailable() {
        return arabicAvailable;
    }

    public void speak(String text, Runnable done) {
        onDone = done;
        if (!ready || tts == null) {
            Log.w(TAG, "speak without a ready engine: " + text);
            main.post(new Runnable() {
                @Override
                public void run() {
                    fireDone();
                }
            });
            return;
        }
        Bundle params = new Bundle();
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, "u" + (++counter));
        Log.i(TAG, "say: " + text);
    }

    public void stop() {
        if (tts != null) tts.stop();
    }

    public void shutdown() {
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {
            }
            tts = null;
        }
        ready = false;
    }

    private void fireDone() {
        final Runnable r = onDone;
        onDone = null;
        if (r != null) main.post(r);
    }
}
