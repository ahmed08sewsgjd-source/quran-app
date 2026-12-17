package com.ahmedsewsy.assistant;

import java.util.Calendar;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Turns what he said into a {@link Command}. Pure Java on purpose: every rule here is covered by
 * unit tests that run on a plain JVM, so the wording can be tuned without a phone in hand.
 */
public final class CommandParser {

    private CommandParser() {}

    private static final String[] PAUSE_WORDS = {
        "وقف", "اوقف", "إيقاف", "ايقاف", "اسكت", "سكت", "بس كده", "كفايه", "كفاية",
        "هد الصوت", "اقفل الصوت", "اقفل القران"
    };

    private static final String[] RESUME_WORDS = {
        "كمل", "اكم", "واصل", "رجع الصوت", "شغل تاني", "رجع القران"
    };

    private static final String[] REMINDER_WORDS = {
        "فكرني", "ذكرني", "نبهني", "افتكرني", "منبه", "تذكير", "فكرنى"
    };

    private static final String[] PLAY_VERBS = {
        "شغل", "شغلي", "افتح", "سمعني", "هات", "ابدا", "ابدأ", "حط", "عايز اسمع"
    };

    private static final String[] QURAN_WORDS = {
        "قران", "مصحف", "تلاوه", "تلاوه", "سوره", "سورة"
    };

    private static final String[] DATE_WORDS = {
        "تاريخ", "النهارده", "انهارده", "اليوم", "التاريخ"
    };

    private static final String[] ASK_WORDS = {
        "كام", "ايه", "قد ايه", "انهي", "امتي", "ايه"
    };

    private static final String[] TIME_WORDS = {
        "الساعه", "الوقت", "ساعه"
    };

    private static final String[] HELP_WORDS = {
        "بتعرف تعمل", "تقدر تعمل", "انت مين", "مين انت", "مساعده", "مساعدة",
        "اعمل ايه", "الاوامر", "الأوامر", "بتعمل ايه", "تقدر تساعدني", "تعرف تعمل ايه"
    };

    private static final String[] GREETINGS = {
        "هاي", "هاي يا عز", "هلا", "هلا يا عز", "اهلا", "اهلا يا عز", "مرحبا", "مرحبا يا عز",
        "السلام عليكم", "السلام عليكم يا عز", "سلام", "صباح الخير", "مساء الخير", "هالو"
    };

    private static final String[] NUMBER_WORDS = {
        "واحد", "واحده", "اتنين", "اثنين", "تلاته", "ثلاثه", "تلات", "اربعه", "اربع",
        "خمسه", "خمس", "سته", "ست", "سبعه", "سبع", "تمانيه", "ثمانيه", "تمان",
        "تسعه", "تسع", "عشره", "عشر", "حداشر", "احداشر", "احدعشر", "حدعشر",
        "اتناشر", "اثناشر", "اتناعشر", "اثناعشر", "عشرين", "تلاتين", "اربعين",
        "خمسين", "نص", "تلت", "ربع"
    };

    private static final String[] STRIP_FOR_TEXT = {
        "فكرني", "ذكرني", "نبهني", "افتكرني", "منبه", "تذكير", "لو سمحت",
        "بعد", "الساعه", "بكره", "غدا", "النهارده", "الصبح", "الفجر",
        "بالليل", "الليل", "بعد الضهر", "العصر", "المغرب", "العشا", "العشاء",
        "و", "الا", "دقيقه", "دقايق", "دقيقتين", "ساعه", "ساعات", "ساعتين",
        "ثانيه", "ثواني", "ثانيتين", "على", "ان", "انه", "فى", "في", "يا"
    };

    public static Command parse(String text, long now) {
        String n = ArabicText.normalize(text);
        if (n.isEmpty()) return new Command(Command.Type.UNKNOWN, text);

        if (ArabicText.hasAny(n, PAUSE_WORDS)) return new Command(Command.Type.PAUSE, text);
        if (ArabicText.hasAny(n, RESUME_WORDS)) return new Command(Command.Type.RESUME, text);

        if (ArabicText.hasAny(n, REMINDER_WORDS)) {
            Command c = new Command(Command.Type.REMINDER, text);
            c.reminderAtMillis = parseWhen(n, now);
            c.reminderText = extractReminderText(n);
            return c;
        }

        boolean playVerb = ArabicText.hasAny(n, PLAY_VERBS);
        boolean quranWord = ArabicText.hasAny(n, QURAN_WORDS);
        int surah = findSurah(n);
        Reciters.Reciter reciter = Reciters.detect(n);

        if (playVerb && (quranWord || surah > 0 || reciter != null)) {
            Command c = new Command(Command.Type.PLAY_QURAN, text);
            c.surahNumber = surah;
            c.reciterKey = reciter == null ? null : reciter.key;
            return c;
        }
        if (!playVerb && quranWord && (surah > 0 || reciter != null)) {
            Command c = new Command(Command.Type.PLAY_QURAN, text);
            c.surahNumber = surah;
            c.reciterKey = reciter == null ? null : reciter.key;
            return c;
        }

        if (ArabicText.hasAny(n, DATE_WORDS) && ArabicText.hasAny(n, ASK_WORDS)) {
            return new Command(Command.Type.DATE, text);
        }
        if (ArabicText.hasAny(n, TIME_WORDS)) {
            return new Command(Command.Type.TIME, text);
        }
        if (ArabicText.hasAny(n, HELP_WORDS)) {
            return new Command(Command.Type.HELP, text);
        }

        if (isGreeting(n)) return new Command(Command.Type.GREETING, text);

        if (n.split(" ").length <= 1) return new Command(Command.Type.UNKNOWN, text);

        Command q = new Command(Command.Type.QUESTION, text);
        q.question = text;
        return q;
    }

    /** A greeting on its own, with nothing asked after it. */
    static boolean isGreeting(String normalized) {
        if (WakeWord.contains(normalized) && WakeWord.strip(normalized).trim().isEmpty()) return true;
        String stripped = WakeWord.strip(normalized).trim();
        String body = stripped.isEmpty() ? normalized : stripped;
        for (String g : GREETINGS) {
            String ng = ArabicText.normalize(g);
            String withoutWake = WakeWord.strip(ng).trim();
            String target = withoutWake.isEmpty() ? ng : withoutWake;
            if (body.equals(target)) return true;
        }
        return false;
    }

    // ---------------------------------------------------------------- surah

    static int findSurah(String normalized) {
        String[] tokens = normalized.split(" ");
        int best = 0;
        int bestLen = 0;
        for (int i = 0; i < Surahs.NAMES.length; i++) {
            String[] nameTokens = ArabicText.normalize(Surahs.NAMES[i]).split(" ");
            if (nameTokens.length >= bestLen && containsRun(tokens, nameTokens)) {
                best = i + 1;
                bestLen = nameTokens.length;
            }
        }
        if (best > 0) return best;
        // "سورة 18" or "سورة رقم 18"
        for (int i = 0; i < tokens.length; i++) {
            if (tokens[i].equals("سوره") || tokens[i].equals("رقم")) {
                for (int j = i + 1; j < tokens.length && j <= i + 2; j++) {
                    int v = number(tokens[j]);
                    if (v >= 1 && v <= Surahs.count()) return v;
                }
            }
        }
        return 0;
    }

    private static boolean containsRun(String[] haystack, String[] needle) {
        for (int i = 0; i + needle.length <= haystack.length; i++) {
            boolean ok = true;
            for (int j = 0; j < needle.length; j++) {
                if (!haystack[i + j].equals(needle[j])) {
                    ok = false;
                    break;
                }
            }
            if (ok) return true;
        }
        return false;
    }

    // ---------------------------------------------------------------- reminders

    private static final Pattern AFTER = Pattern.compile(
            "بعد (نص ساعه|ساعه|ساعتين|(\\S+) (دقا[\\p{L}]*|دقيق[\\p{L}]*|ساع[\\p{L}]*|ثان[\\p{L}]*))");

    /** Absolute time in millis, or 0 when the words did not name a time. */
    static long parseWhen(String normalized, long now) {
        Matcher m = AFTER.matcher(normalized);
        if (m.find()) {
            String whole = m.group(1);
            if (whole != null) {
                if (whole.startsWith("نص")) return now + 30L * 60L * 1000L;
                if (whole.equals("ساعه")) return now + 60L * 60L * 1000L;
                if (whole.equals("ساعتين")) return now + 2L * 60L * 60L * 1000L;
            }
            String amount = m.group(2);
            String unit = m.group(3);
            if (amount != null && unit != null) {
                int v = number(amount);
                if (v > 0) {
                    if (unit.startsWith("دقا") || unit.startsWith("دقيق")) return now + v * 60L * 1000L;
                    if (unit.startsWith("ساع")) return now + v * 60L * 60L * 1000L;
                    if (unit.startsWith("ثان")) return now + v * 1000L;
                }
            }
        }

        boolean tomorrow = ArabicText.hasAny(normalized, "بكره", "غدا", "بكره");
        int nightHint = 0;
        if (ArabicText.hasAny(normalized, "بالليل", "الليل", "بعد الضهر", "بعد الظهر",
                "العصر", "المغرب", "العشا", "العشاء")) {
            nightHint = 1;
        }
        if (ArabicText.hasAny(normalized, "الصبح", "الفجر", "قبل الضهر", "قبل الظهر")) {
            nightHint = -1;
        }

        String[] t = normalized.split(" ");
        for (int i = 0; i < t.length; i++) {
            if (!t[i].equals("الساعه")) continue;
            int j = i + 1;
            boolean toTheHour = false;
            if (j < t.length && (t[j].equals("الا") || t[j].equals("الا"))) {
                toTheHour = true;
                j++;
            }
            if (j >= t.length) continue;
            int h = number(t[j]);
            if (h < 0) continue;
            j++;
            int mins = 0;
            if (j < t.length && t[j].equals("ونص")) {
                mins = 30;
            } else if (j < t.length && t[j].equals("والربع")) {
                mins = 15;
            } else if (j < t.length && t[j].equals("و") && j + 1 < t.length) {
                String w = t[j + 1];
                if (w.equals("نص")) mins = 30;
                else if (w.equals("الربع") || w.equals("ربع")) mins = 15;
                else if (w.equals("تلت")) mins = 20;
                else {
                    int mm = number(w);
                    if (mm >= 0) mins = mm;
                }
            }
            if (toTheHour) mins = -15;
            if (h > 12) {
                // already a 24 hour clock reading
            } else if (nightHint > 0 && h < 12) {
                h += 12;
            } else if (nightHint < 0 && h == 12) {
                h = 0;
            }
            return atClock(h, mins, now, tomorrow);
        }
        return 0L;
    }

    private static long atClock(int hour, int minutes, long now, boolean tomorrow) {
        int total = hour * 60 + minutes;
        int dayShift = 0;
        while (total < 0) {
            total += 24 * 60;
            dayShift--;
        }
        while (total >= 24 * 60) {
            total -= 24 * 60;
            dayShift++;
        }
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        c.set(Calendar.HOUR_OF_DAY, total / 60);
        c.set(Calendar.MINUTE, total % 60);
        if (tomorrow) {
            c.add(Calendar.DAY_OF_YEAR, 1 + dayShift);
        } else if (c.getTimeInMillis() <= now) {
            c.add(Calendar.DAY_OF_YEAR, 1 + dayShift);
        } else {
            c.add(Calendar.DAY_OF_YEAR, dayShift);
        }
        return c.getTimeInMillis();
    }

    static String extractReminderText(String normalized) {
        String s = normalized;
        for (String w : STRIP_FOR_TEXT) {
            String nw = ArabicText.normalize(w);
            if (nw.isEmpty()) continue;
            s = s.replaceAll("(^| )" + Pattern.quote(nw) + "( |$)", " ");
        }
        for (String w : NUMBER_WORDS) {
            String nw = ArabicText.normalize(w);
            if (nw.isEmpty()) continue;
            s = s.replaceAll("(^| )" + Pattern.quote(nw) + "( |$)", " ");
        }
        s = s.replaceAll("\\d+", " ");
        s = s.replaceAll("\\s+", " ").trim();
        return s.isEmpty() ? "تنبيه" : s;
    }

    static int number(String word) {
        if (word == null || word.isEmpty()) return -1;
        String s = ArabicText.toLatinDigits(word);
        if (s.matches("\\d+")) {
            try {
                return Integer.parseInt(s);
            } catch (NumberFormatException e) {
                return -1;
            }
        }
        switch (s) {
            case "واحد": case "واحده": return 1;
            case "اتنين": case "اثنين": return 2;
            case "تلاته": case "ثلاثه": case "تلات": case "تلت": return 3;
            case "اربعه": case "اربع": case "ربع": return 4;
            case "خمسه": case "خمس": return 5;
            case "سته": case "ست": return 6;
            case "سبعه": case "سبع": return 7;
            case "تمانيه": case "ثمانيه": case "تمان": return 8;
            case "تسعه": case "تسع": return 9;
            case "عشره": case "عشر": return 10;
            case "حداشر": case "احداشر": case "احدعشر": case "حدعشر": return 11;
            case "اتناشر": case "اثناشر": case "اتناعشر": case "اثناعشر": return 12;
            case "عشرين": return 20;
            case "تلاتين": return 30;
            case "اربعين": return 40;
            case "خمسين": return 50;
            default: return -1;
        }
    }
}
