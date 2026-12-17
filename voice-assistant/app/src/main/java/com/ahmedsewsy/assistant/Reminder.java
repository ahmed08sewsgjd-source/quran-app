package com.ahmedsewsy.assistant;

/** One reminder he asked for by voice. */
public final class Reminder {
    public final long id;
    public final long at;
    public final String text;

    public Reminder(long id, long at, String text) {
        this.id = id;
        this.at = at;
        this.text = text;
    }
}
