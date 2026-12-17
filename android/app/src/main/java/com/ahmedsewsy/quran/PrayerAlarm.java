package com.ahmedsewsy.quran;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;

/** Fires at a prayer time: notification channel carries the adhan sound. */
public class PrayerAlarm extends BroadcastReceiver {

    static final String CHANNEL_ADHAN = "adhan";
    static final String CHANNEL_QUIET = "prayer";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String name = intent.getStringExtra("name");
        if (name == null) name = "";
        boolean adhan = intent.getBooleanExtra("adhan", false);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();

            Uri sound = Uri.parse("android.resource://" + ctx.getPackageName() + "/" + R.raw.adhan);
            NotificationChannel a = new NotificationChannel(CHANNEL_ADHAN, "الأذان", NotificationManager.IMPORTANCE_HIGH);
            a.setDescription("صوت الأذان عند دخول وقت الصلاة");
            a.setSound(sound, attrs);
            a.enableVibration(true);
            nm.createNotificationChannel(a);

            NotificationChannel q = new NotificationChannel(CHANNEL_QUIET, "تنبيه الصلاة", NotificationManager.IMPORTANCE_HIGH);
            q.setDescription("تنبيه بدون صوت عند دخول وقت الصلاة");
            q.setSound(null, null);
            nm.createNotificationChannel(q);
        }

        Intent open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            b = new Notification.Builder(ctx, adhan ? CHANNEL_ADHAN : CHANNEL_QUIET);
        } else {
            b = new Notification.Builder(ctx);
        }
        b.setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("حان الآن وقت صلاة " + name)
                .setContentText("الله أكبر · Quran recited")
                .setAutoCancel(true)
                .setContentIntent(pi);

        nm.notify(1001, b.build());
    }
}
