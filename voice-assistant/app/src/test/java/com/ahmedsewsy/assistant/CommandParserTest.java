package com.ahmedsewsy.assistant;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.Calendar;

public class CommandParserTest {

    /** A fixed reference moment: Thursday 17 December 2026, 14:20 local time. */
    private long now() {
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(2026, Calendar.DECEMBER, 17, 14, 20, 0);
        return c.getTimeInMillis();
    }

    @Test
    public void playsQuranOnCommand() {
        Command c = CommandParser.parse("شغل قرآن", now());
        assertEquals(Command.Type.PLAY_QURAN, c.type);
        assertEquals(0, c.surahNumber);
    }

    @Test
    public void understandsANamedSurah() {
        Command c = CommandParser.parse("شغل سورة الكهف", now());
        assertEquals(Command.Type.PLAY_QURAN, c.type);
        assertEquals(18, c.surahNumber);
    }

    @Test
    public void understandsANamedReciter() {
        Command c = CommandParser.parse("شغل سورة يس بصوت المنشاوي", now());
        assertEquals(Command.Type.PLAY_QURAN, c.type);
        assertEquals(36, c.surahNumber);
        assertEquals("minsh", c.reciterKey);
    }

    @Test
    public void understandsAReciterWithoutASurah() {
        Command c = CommandParser.parse("شغل القرآن بصوت السديس", now());
        assertEquals(Command.Type.PLAY_QURAN, c.type);
        assertEquals("sds", c.reciterKey);
    }

    @Test
    public void understandsASurahByNumber() {
        Command c = CommandParser.parse("شغل سورة رقم 18", now());
        assertEquals(Command.Type.PLAY_QURAN, c.type);
        assertEquals(18, c.surahNumber);
    }

    @Test
    public void pausesAndResumes() {
        assertEquals(Command.Type.PAUSE, CommandParser.parse("وقف", now()).type);
        assertEquals(Command.Type.PAUSE, CommandParser.parse("أوقف القرآن", now()).type);
        assertEquals(Command.Type.RESUME, CommandParser.parse("كمّل", now()).type);
        assertEquals(Command.Type.RESUME, CommandParser.parse("واصل", now()).type);
    }

    @Test
    public void tellsTheTimeAndDate() {
        assertEquals(Command.Type.TIME, CommandParser.parse("الساعة كام", now()).type);
        assertEquals(Command.Type.TIME, CommandParser.parse("الوقت", now()).type);
        assertEquals(Command.Type.DATE, CommandParser.parse("النهاردة كام", now()).type);
        assertEquals(Command.Type.DATE, CommandParser.parse("إيه تاريخ النهاردة", now()).type);
    }

    @Test
    public void setsAReminderInMinutes() {
        Command c = CommandParser.parse("فكرني بعد ١٠ دقايق أشرب مية", now());
        assertEquals(Command.Type.REMINDER, c.type);
        assertEquals(now() + 10L * 60L * 1000L, c.reminderAtMillis);
        assertTrue(c.reminderText, c.reminderText.contains("اشرب"));
    }

    @Test
    public void setsAReminderWithNumberWords() {
        Command c = CommandParser.parse("فكرني بعد خمس دقايق أرد على المكالمة", now());
        assertEquals(Command.Type.REMINDER, c.type);
        assertEquals(now() + 5L * 60L * 1000L, c.reminderAtMillis);
    }

    @Test
    public void setsAReminderHalfAnHourAway() {
        Command c = CommandParser.parse("فكرني بعد نص ساعة", now());
        assertEquals(now() + 30L * 60L * 1000L, c.reminderAtMillis);
    }

    @Test
    public void setsAReminderAtAClockTimeTonight() {
        Command c = CommandParser.parse("فكرني الساعة ٩ بالليل", now());
        assertEquals(Command.Type.REMINDER, c.type);
        Calendar at = Calendar.getInstance();
        at.setTimeInMillis(c.reminderAtMillis);
        assertEquals(21, at.get(Calendar.HOUR_OF_DAY));
        assertEquals(0, at.get(Calendar.MINUTE));
        assertEquals(Calendar.DECEMBER, at.get(Calendar.MONTH));
        assertEquals(17, at.get(Calendar.DAY_OF_MONTH));
    }

    @Test
    public void setsAReminderAtAClockTimeTomorrowMorning() {
        Command c = CommandParser.parse("فكرني بكرة الصبح الساعة ٧ أصحى", now());
        Calendar at = Calendar.getInstance();
        at.setTimeInMillis(c.reminderAtMillis);
        assertEquals(7, at.get(Calendar.HOUR_OF_DAY));
        assertEquals(18, at.get(Calendar.DAY_OF_MONTH));
    }

    @Test
    public void rollsAPastClockTimeToTomorrow() {
        Command c = CommandParser.parse("فكرني الساعة ٩ الصبح", now());
        Calendar at = Calendar.getInstance();
        at.setTimeInMillis(c.reminderAtMillis);
        assertEquals(9, at.get(Calendar.HOUR_OF_DAY));
        assertEquals(18, at.get(Calendar.DAY_OF_MONTH));
    }

    @Test
    public void saysWhenTheTimeWasNotUnderstood() {
        Command c = CommandParser.parse("فكرني بحاجة", now());
        assertEquals(Command.Type.REMINDER, c.type);
        assertEquals(0L, c.reminderAtMillis);
    }

    @Test
    public void sendsEverythingElseToTheAnswerEngine() {
        Command c = CommandParser.parse("إيه هي عاصمة فرنسا", now());
        assertEquals(Command.Type.QUESTION, c.type);
        assertNotNull(c.question);
        assertEquals(Command.Type.QUESTION, CommandParser.parse("ليه السما زرقا", now()).type);
    }

    @Test
    public void explainsItself() {
        assertEquals(Command.Type.HELP, CommandParser.parse("انت مين", now()).type);
        assertEquals(Command.Type.HELP, CommandParser.parse("تقدر تعمل ايه", now()).type);
    }

    @Test
    public void aGreetingOnItsOwnAsksForOrders() {
        assertEquals(Command.Type.GREETING, CommandParser.parse("هاي", now()).type);
        assertEquals(Command.Type.GREETING, CommandParser.parse("السلام عليكم", now()).type);
        assertEquals(Command.Type.GREETING, CommandParser.parse("هاي يا عز", now()).type);
        assertEquals(Command.Type.GREETING, CommandParser.parse("يا عز", now()).type);
        assertEquals(Command.Type.GREETING, CommandParser.parse("أهلاً", now()).type);
    }

    @Test
    public void aGreetingWithAQuestionIsStillAQuestion() {
        assertEquals(Command.Type.TIME, CommandParser.parse("هاي الساعة كام", now()).type);
    }

    @Test
    public void shrugsAtNoise() {
        assertEquals(Command.Type.UNKNOWN, CommandParser.parse("همم", now()).type);
    }

    @Test
    public void everySurahNameIsUnderstood() {
        for (int i = 0; i < Surahs.NAMES.length; i++) {
            Command c = CommandParser.parse("شغل سورة " + Surahs.NAMES[i], now());
            assertEquals(Surahs.NAMES[i], Command.Type.PLAY_QURAN, c.type);
            assertEquals(Surahs.NAMES[i], i + 1, c.surahNumber);
        }
    }
}
