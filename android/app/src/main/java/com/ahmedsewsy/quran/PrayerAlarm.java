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
        String muezzin = intent.getStringExtra("muezzin");
        if (muezzin == null || muezzin.length() == 0) muezzin = "1";
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();

            // one channel per muezzin: a channel keeps the sound it was created with
            String chan = CHANNEL_ADHAN + "_" + muezzin;
            Uri sound = Uri.parse("android.resource://" + ctx.getPackageName() + "/" + adhanRes(muezzin));
            NotificationChannel a = new NotificationChannel(chan, adhanTitle(muezzin), NotificationManager.IMPORTANCE_HIGH);
            a.setDescription("صوت الأذان عند دخول وقت الصلاة");
            a.setSound(sound, attrs);
            a.enableVibration(true);
            nm.createNotificationChannel(a);
            if (!"1".equals(muezzin)) nm.deleteNotificationChannel(CHANNEL_ADHAN);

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
            b = new Notification.Builder(ctx, adhan ? (CHANNEL_ADHAN + "_" + muezzin) : CHANNEL_QUIET);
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

    /** The bundled recording for each muezzin, matching audio/adhan-N.mp3 in the app. */
    static int adhanRes(String muezzin) {
        switch (muezzin) {
            case "2": return R.raw.adhan_2;
            case "3": return R.raw.adhan_3;
            case "4": return R.raw.adhan_4;
            default: return R.raw.adhan_1;
        }
    }

    static String adhanTitle(String muezzin) {
        switch (muezzin) {
            case "2": return "الأذان · عبد الباسط عبد الصمد";
            case "3": return "الأذان · الشيخ أشرف عفيفي";
            case "4": return "الأذان · الشيخ أحمد نحاس";
            default: return "الأذان · مشاري العفاسي";
        }
    }
}
