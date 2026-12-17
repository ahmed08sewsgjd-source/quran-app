package com.ahmedsewsy.assistant;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

/** Arms the phone's alarm clock so a reminder fires even when the app is closed. */
public final class ReminderScheduler {

    private static final String TAG = "ReminderScheduler";

    private ReminderScheduler() {}

    public static void schedule(Context context, Reminder r) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = pending(context, r);
        try {
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                Log.w(TAG, "exact alarms not allowed; using an inexact alarm");
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.at, pi);
            } else if (Build.VERSION.SDK_INT >= 23) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.at, pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, r.at, pi);
            }
            Log.i(TAG, "scheduled " + r.id + " at " + r.at + ": " + r.text);
        } catch (Exception e) {
            Log.w(TAG, "could not schedule " + r.id, e);
        }
    }

    public static void cancel(Context context, Reminder r) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.cancel(pending(context, r));
    }

    public static void rescheduleAll(Context context) {
        long now = System.currentTimeMillis();
        for (Reminder r : ReminderStore.all(context)) {
            if (r.at > now) schedule(context, r);
        }
    }

    private static PendingIntent pending(Context context, Reminder r) {
        Intent i = new Intent(context, ReminderReceiver.class);
        i.putExtra("id", r.id);
        i.putExtra("at", r.at);
        i.putExtra("text", r.text);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, (int) (r.id % 1000000L), i, flags);
    }
}
