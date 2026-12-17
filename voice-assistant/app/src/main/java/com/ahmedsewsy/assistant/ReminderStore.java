package com.ahmedsewsy.assistant;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Reminders live in SharedPreferences so they survive the app being closed or the phone rebooting. */
public final class ReminderStore {

    private static final String PREFS = "assistant_reminders";
    private static final String KEY = "items";

    private ReminderStore() {}

    public static List<Reminder> all(Context context) {
        List<Reminder> out = new ArrayList<>();
        SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = p.getString(KEY, "[]");
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                out.add(new Reminder(o.optLong("id"), o.optLong("at"), o.optString("text")));
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    public static Reminder add(Context context, long at, String text) {
        Reminder r = new Reminder(System.currentTimeMillis(), at, text == null ? "تنبيه" : text);
        List<Reminder> items = all(context);
        items.add(r);
        save(context, items);
        return r;
    }

    public static void remove(Context context, long id) {
        List<Reminder> items = all(context);
        List<Reminder> keep = new ArrayList<>();
        for (Reminder r : items) {
            if (r.id != id) keep.add(r);
        }
        save(context, keep);
    }

    public static void save(Context context, List<Reminder> items) {
        JSONArray arr = new JSONArray();
        for (Reminder r : items) {
            try {
                JSONObject o = new JSONObject();
                o.put("id", r.id);
                o.put("at", r.at);
                o.put("text", r.text);
                arr.put(o);
            } catch (Exception ignored) {
            }
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString(KEY, arr.toString()).apply();
    }
}
