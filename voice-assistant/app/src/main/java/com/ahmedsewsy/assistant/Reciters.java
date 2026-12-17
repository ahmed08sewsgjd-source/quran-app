package com.ahmedsewsy.assistant;

/** Reciters, and the public Quran audio servers that stream them (mp3quran.net). */
public final class Reciters {

    public static final class Reciter {
        public final String key;
        public final String name;
        public final String baseUrl;
        public final String[] aliases;

        Reciter(String key, String name, String baseUrl, String... aliases) {
            this.key = key;
            this.name = name;
            this.baseUrl = baseUrl;
            this.aliases = aliases;
        }
    }

    private Reciters() {}

    public static final Reciter[] ALL = {
        new Reciter("afs", "مشاري العفاسي", "https://server8.mp3quran.net/afs/",
                "العفاسي", "مشاري العفاسي", "مشاري", "عفاسي"),
        new Reciter("sds", "عبد الرحمن السديس", "https://server11.mp3quran.net/sds/",
                "السديس", "عبد الرحمن السديس", "عبدالرحمن السديس"),
        new Reciter("maher", "ماهر المعيقلي", "https://server12.mp3quran.net/maher/",
                "المعيقلي", "ماهر المعيقلي", "ماهر"),
        new Reciter("yasser", "ياسر الدوسري", "https://server11.mp3quran.net/yasser/",
                "الدوسري", "ياسر الدوسري", "ياسر"),
        new Reciter("minsh", "محمد صديق المنشاوي", "https://server10.mp3quran.net/minsh/",
                "المنشاوي", "منشاوي", "محمد صديق المنشاوي"),
        new Reciter("basit", "عبد الباسط عبد الصمد", "https://server7.mp3quran.net/basit/",
                "عبد الباسط", "عبدالباسط", "الباسط"),
        new Reciter("husr", "محمود خليل الحصري", "https://server13.mp3quran.net/husr/",
                "الحصري", "حصري", "محمود الحصري"),
        new Reciter("s_gmd", "سعد الغامدي", "https://server7.mp3quran.net/s_gmd/",
                "الغامدي", "سعد الغامدي"),
        new Reciter("ajm", "أحمد العجمي", "https://server10.mp3quran.net/ajm/",
                "العجمي", "احمد العجمي"),
        new Reciter("bsfr", "عبد الله بصفر", "https://server6.mp3quran.net/bsfr/",
                "بصفر", "عبد الله بصفر")
    };

    public static Reciter defaultReciter() {
        return ALL[0];
    }

    public static Reciter byKey(String key) {
        for (Reciter r : ALL) {
            if (r.key.equals(key)) return r;
        }
        return ALL[0];
    }

    /** The reciter he named, or null. */
    public static Reciter detect(String normalizedText) {
        for (Reciter r : ALL) {
            for (String alias : r.aliases) {
                String na = ArabicText.normalize(alias);
                if (!na.isEmpty() && normalizedText.contains(na)) return r;
            }
        }
        return null;
    }

    /** Stream URL for one surah: the servers lay them out as 001.mp3 .. 114.mp3. */
    public static String url(Reciter r, int surahNumber) {
        return r.baseUrl + String.format(java.util.Locale.US, "%03d", surahNumber) + ".mp3";
    }
}
