package com.ahmedsewsy.assistant;

/**
 * The single seam for open-ended questions.
 *
 * <p>Everything the assistant can answer by itself (Quran, time, date, reminders) never comes here.
 * Anything else he asks lands in {@link #ask} and the answer is spoken back. Wiring a real AI
 * service means writing one implementation of this interface and returning it from
 * {@link AnswerEngines#create()} - nothing else in the app changes.</p>
 */
public interface AnswerEngine {

    interface Callback {
        /** A real answer, in Arabic, ready to be spoken. */
        void onAnswer(String answer);

        /** No answer available. The assistant says plainly, in Arabic, that it cannot answer. */
        void onUnavailable(String reason);
    }

    void ask(String question, Callback callback);
}
