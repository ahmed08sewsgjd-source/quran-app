package com.ahmedsewsy.assistant;

/** The wake word: what he says to start talking ("يا عز"). */
public final class WakeWord {

    private WakeWord() {}

    /**
     * Spellings the recogniser is likely to produce for "يا عز", after normalisation.
     * The longest match wins when stripping.
     */
    private static final String[] VARIANTS = {
        "يا عز الدين",
        "يا عزيز",
        "يا عزو",
        "يا عز",
        "ياعز",
        "هيا عزيز",
        "هيا عز",
        "يعز",
        "يا عذ"
    };

    public static boolean contains(String text) {
        String n = ArabicText.normalize(text);
        if (n.isEmpty()) return false;
        for (String v : VARIANTS) {
            String nv = ArabicText.normalize(v);
            if (!nv.isEmpty() && n.contains(nv)) return true;
        }
        return false;
    }

    /** Everything he said after the wake word, or "" when there was nothing else. */
    public static String strip(String text) {
        String n = ArabicText.normalize(text);
        int at = -1;
        int len = 0;
        for (String v : VARIANTS) {
            String nv = ArabicText.normalize(v);
            if (nv.isEmpty()) continue;
            int i = n.indexOf(nv);
            if (i >= 0 && nv.length() > len) {
                at = i;
                len = nv.length();
            }
        }
        if (at < 0) return "";
        return n.substring(at + len).trim();
    }
}
