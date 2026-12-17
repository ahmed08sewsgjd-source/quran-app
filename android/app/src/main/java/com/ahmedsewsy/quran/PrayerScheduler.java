package com.ahmedsewsy.quran;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/** Schedules the five prayers as exact alarms so the adhan sounds with the phone locked. */
public class PrayerScheduler {

    static final String PREFS = "quran_native";

    public static void schedule(Context ctx, String json, boolean adhan) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        cancelAll(ctx);

        String muezzin = "1";
        JSONArray times = null;
        try {
            JSONObject root = new JSONObject(json);
            muezzin = root.optString("muezzin", "1");
            times = root.optJSONArray("times");
        } catch (Exception ignored) {
        }

        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("times", json)
                .putBoolean("adhan", adhan)
                .putString("muezzin", muezzin)
                .apply();
        if (times == null) return;
        long now = System.currentTimeMillis();
        try {
            for (int i = 0; i < times.length(); i++) {
                JSONObject t = times.getJSONObject(i);
                long ms = t.optLong("ms", 0L);
                if (ms <= now + 5000L) continue;
                Intent in = new Intent(ctx, PrayerAlarm.class);
                in.putExtra("name", t.optString("name", ""));
                in.putExtra("adhan", adhan);
                in.putExtra("muezzin", muezzin);
                PendingIntent pi = PendingIntent.getBroadcast(
                        ctx, 100 + i, in,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                boolean exact = true;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) exact = am.canScheduleExactAlarms();
                if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, ms, pi);
                else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, ms, pi);
            }
        } catch (Exception ignored) {
        }
    }

    public static void reschedule(Context ctx) {
        String json = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("times", null);
        boolean adhan = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("adhan", false);
        if (json != null) schedule(ctx, json, adhan);
    }

    static void cancelAll(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        for (int i = 0; i < 10; i++) {
            Intent in = new Intent(ctx, PrayerAlarm.class);
            PendingIntent pi = PendingIntent.getBroadcast(
                    ctx, 100 + i, in,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            am.cancel(pi);
        }
    }
}
