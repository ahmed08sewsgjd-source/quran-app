package com.ahmedsewsy.assistant;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/** After a reboot or an app update the alarms are gone; put the reminders back. */
public class BootReceiver extends BroadcastReceiver {

    private static final String TAG = "BootReceiver";

    @Override
    public void onReceive(Context context, Intent intent) {
        Log.i(TAG, "rescheduling reminders after " + intent.getAction());
        ReminderScheduler.rescheduleAll(context);
    }
}
