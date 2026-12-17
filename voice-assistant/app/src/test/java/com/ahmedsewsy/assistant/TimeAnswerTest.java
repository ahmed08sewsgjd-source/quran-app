package com.ahmedsewsy.assistant;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.Calendar;
import java.util.TimeZone;

public class TimeAnswerTest {

    private static final TimeZone CAIRO = TimeZone.getTimeZone("Africa/Cairo");

    private long at(int year, int month, int day, int hour, int minute) {
        Calendar c = Calendar.getInstance(CAIRO);
        c.clear();
        c.set(year, month, day, hour, minute, 0);
        return c.getTimeInMillis();
    }

    @Test
    public void readsTheClockInEgyptianArabic() {
        assertEquals("الساعة ٧ و نص بالليل", TimeAnswer.time(at(2026, Calendar.DECEMBER, 17, 19, 30), CAIRO));
        assertEquals("الساعة ٢ و ٥ دقيقة بعد الضهر", TimeAnswer.time(at(2026, Calendar.DECEMBER, 17, 14, 5), CAIRO));
        assertEquals("الساعة ٧ و ربع الصبح", TimeAnswer.time(at(2026, Calendar.DECEMBER, 17, 7, 15), CAIRO));
        assertEquals("الساعة ١٢ إلا ربع بالليل", TimeAnswer.time(at(2026, Calendar.DECEMBER, 17, 23, 45), CAIRO));
    }

    @Test
    public void readsTheDateInEgyptianArabic() {
        assertEquals("النهاردة الخميس ١٧ ديسمبر ٢٠٢٦",
                TimeAnswer.date(at(2026, Calendar.DECEMBER, 17, 14, 20), CAIRO));
    }

    @Test
    public void saysWhenTheReminderIsDue() {
        long now = at(2026, Calendar.DECEMBER, 17, 14, 20);
        assertTrue(TimeAnswer.reminderAt(now + 10 * 60 * 1000L, now, CAIRO).contains("هفكرك"));
        assertTrue(TimeAnswer.reminderAt(at(2026, Calendar.DECEMBER, 18, 7, 0), now, CAIRO).contains("بكرة"));
    }
}
