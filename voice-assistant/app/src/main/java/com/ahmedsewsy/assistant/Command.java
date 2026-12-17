package com.ahmedsewsy.assistant;

/** One thing he asked for, after the words were understood. */
public final class Command {

    public enum Type {
        PLAY_QURAN, PAUSE, RESUME, STOP, TIME, DATE, REMINDER, QUESTION, HELP, GREETING, UNKNOWN
    }

    public final Type type;
    public final String raw;

    /** 1..114 when he named a surah, 0 when he did not. */
    public int surahNumber = 0;
    /** Reciter key when he named one, null otherwise. */
    public String reciterKey = null;
    /** What to remind him about. */
    public String reminderText = null;
    /** When the reminder is due; 0 when the time was not understood. */
    public long reminderAtMillis = 0L;
    /** The open question, handed to the answer engine. */
    public String question = null;

    public Command(Type type, String raw) {
        this.type = type;
        this.raw = raw;
    }

    @Override
    public String toString() {
        StringBuilder sb = new StringBuilder(type.name());
        if (surahNumber > 0) sb.append(" surah=").append(surahNumber);
        if (reciterKey != null) sb.append(" reciter=").append(reciterKey);
        if (reminderText != null) sb.append(" reminder=").append(reminderText).append("@").append(reminderAtMillis);
        return sb.toString();
    }
}
