package com.ahmedsewsy.assistant;

import java.util.Calendar;
import java.util.TimeZone;

/** What the assistant says when he asks for the time, the date, or when a reminder is set for. */
public final class TimeAnswer {

    private TimeAnswer() {}

    private static final String[] WEEKDAYS = {
        "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"
    };

    private static final String[] MONTHS = {
        "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
        "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
    };

    public static String time(long now) {
        return time(now, TimeZone.getDefault());
    }

    public static String time(long now, TimeZone tz) {
        Calendar c = Calendar.getInstance(tz);
        c.setTimeInMillis(now);
        int h = c.get(Calendar.HOUR_OF_DAY);
        int m = c.get(Calendar.MINUTE);
        return "الساعة " + ArabicText.arabicDigits(hourFor(h, m)) + minutesPart(m) + " " + period(h);
    }

    public static String date(long now) {
        return date(now, TimeZone.getDefault());
    }

    public static String date(long now, TimeZone tz) {
        Calendar c = Calendar.getInstance(tz);
        c.setTimeInMillis(now);
        int dow = c.get(Calendar.DAY_OF_WEEK) - 1;
        if (dow < 0) dow = 0;
        return "النهاردة " + WEEKDAYS[dow] + " "
                + ArabicText.arabicDigits(c.get(Calendar.DAY_OF_MONTH)) + " "
                + MONTHS[c.get(Calendar.MONTH)] + " "
                + ArabicText.arabicDigits(c.get(Calendar.YEAR));
    }

    /** "هفكرك الساعة ٧ و نص بالليل" or "هفكرك بكرة الساعة ...". */
    public static String reminderAt(long at, long now) {
        return reminderAt(at, now, TimeZone.getDefault());
    }

    public static String reminderAt(long at, long now, TimeZone tz) {
        Calendar a = Calendar.getInstance(tz);
        a.setTimeInMillis(at);
        Calendar b = Calendar.getInstance(tz);
        b.setTimeInMillis(now);
        boolean sameDay = a.get(Calendar.YEAR) == b.get(Calendar.YEAR)
                && a.get(Calendar.DAY_OF_YEAR) == b.get(Calendar.DAY_OF_YEAR);
        boolean tomorrow = false;
        if (!sameDay) {
            Calendar t = Calendar.getInstance(tz);
            t.setTimeInMillis(now);
            t.add(Calendar.DAY_OF_YEAR, 1);
            tomorrow = t.get(Calendar.YEAR) == a.get(Calendar.YEAR)
                    && t.get(Calendar.DAY_OF_YEAR) == a.get(Calendar.DAY_OF_YEAR);
        }
        int h = a.get(Calendar.HOUR_OF_DAY);
        int m = a.get(Calendar.MINUTE);
        String when = "الساعة " + ArabicText.arabicDigits(hourFor(h, m)) + minutesPart(m) + " " + period(h);
        if (sameDay) return "هفكرك " + when;
        if (tomorrow) return "هفكرك بكرة " + when;
        return "هفكرك يوم " + ArabicText.arabicDigits(a.get(Calendar.DAY_OF_MONTH)) + " "
                + MONTHS[a.get(Calendar.MONTH)] + " " + when;
    }

    private static int hour12(int h24) {
        int h = h24 % 12;
        return h == 0 ? 12 : h;
    }

    /** "١٢ إلا ربع" for 23:45, the way it is actually said. */
    private static int hourFor(int h24, int minute) {
        return minute == 45 ? hour12((h24 + 1) % 24 == 0 ? 24 : (h24 + 1) % 24) : hour12(h24);
    }

    private static String minutesPart(int m) {
        if (m == 0) return "";
        if (m == 15) return " و ربع";
        if (m == 30) return " و نص";
        if (m == 45) return " إلا ربع";
        return " و " + ArabicText.arabicDigits(m) + " دقيقة";
    }

    private static String period(int h24) {
        if (h24 < 5) return "بالليل";
        if (h24 < 12) return "الصبح";
        if (h24 < 17) return "بعد الضهر";
        return "بالليل";
    }
}
