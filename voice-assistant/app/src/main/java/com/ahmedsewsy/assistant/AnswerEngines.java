package com.ahmedsewsy.assistant;

import android.util.Log;

/**
 * Where the AI service gets plugged in. This is the only place to touch.
 *
 * <p>To add a service later: write a class that implements {@link AnswerEngine}, then return it
 * from {@link #create()}. Keep the API key somewhere the app reads at runtime, never in this
 * repository. Until that exists, {@link #create()} returns an engine that says honestly that it
 * cannot answer, so the assistant never invents one.</p>
 */
public final class AnswerEngines {

    private static final String TAG = "AnswerEngines";

    private AnswerEngines() {}

    public static AnswerEngine create() {
        Log.i(TAG, "no AI service configured; open questions will be declined out loud");
        return new NotConfiguredAnswerEngine();
    }
}

/** The honest default: it cannot answer open questions yet, and says so. */
final class NotConfiguredAnswerEngine implements AnswerEngine {

    static final String SPOKEN =
            "مش عارف أجاوب على السؤال ده. لسه ما وصّلتنيش بخدمة ذكاء اصطناعي، ومش هخترع لك إجابة.";

    @Override
    public void ask(String question, Callback callback) {
        callback.onUnavailable("no_engine_configured");
    }
}
