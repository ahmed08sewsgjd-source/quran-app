package com.ahmedsewsy.assistant;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

/** Fires when a reminder is due: a notification that sounds and a spoken line. */
public class ReminderReceiver extends BroadcastReceiver {

    private static final String TAG = "ReminderReceiver";
    public static final String CHANNEL_REMINDERS = "assistant_reminders";

    @Override
    public void onReceive(Context context, Intent intent) {
        final long id = intent.getLongExtra("id", 0L);
        final String text = intent.getStringExtra("text");
        Log.i(TAG, "reminder fired: " + id + " " + text);
        if (text == null) return;

        ReminderStore.remove(context, id);
        notify(context, id, text);
        speak(context, text);

        Intent ui = new Intent(AssistantService.ACTION_REMINDER_FIRED);
        ui.setPackage(context.getPackageName());
        ui.putExtra("text", text);
        context.sendBroadcast(ui);
    }

    private void notify(Context context, long id, String text) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_REMINDERS, "التذكيرات",
                    NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("التنبيهات اللي بيفكرك بيها");
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(context, MainActivity.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent content = PendingIntent.getActivity(context, 7, open, flags);

        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            b = new Notification.Builder(context, CHANNEL_REMINDERS);
        } else {
            b = new Notification.Builder(context);
            b.setPriority(Notification.PRIORITY_HIGH);
        }
        b.setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle("⏰ فاكرك")
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setContentIntent(content)
                .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
                .setVibrate(new long[]{0, 400, 250, 400});
        try {
            nm.notify((int) (1000 + (id % 1000)), b.build());
        } catch (Exception e) {
            Log.w(TAG, "notification failed", e);
        }
    }

    private void speak(final Context context, final String text) {
        final Handler main = new Handler(Looper.getMainLooper());
        final Voice voice = new Voice(context);
        Runnable readText = new Runnable() {
            @Override
            public void run() {
                final Tts tts = new Tts(context, new Tts.Listener() {
                    @Override
                    public void onReady(boolean arabicAvailable) {
                    }
                });
                tts.init();
                main.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        tts.speak(text, new Runnable() {
                            @Override
                            public void run() {
                                main.postDelayed(new Runnable() {
                                    @Override
                                    public void run() {
                                        tts.shutdown();
                                    }
                                }, 1500);
                            }
                        });
                    }
                }, 1200);
            }
        };
        if (!voice.play("13_reminder_fire", readText)) {
            readText.run();
        }
    }
}
