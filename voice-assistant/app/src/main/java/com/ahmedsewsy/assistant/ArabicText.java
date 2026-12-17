package com.ahmedsewsy.assistant;

/** Arabic text helpers: normalising what the recogniser returns, and writing Arabic digits out. */
public final class ArabicText {

    private ArabicText() {}

    private static final String DIACRITICS = "[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]";

    /** Unifies letter shapes and strips everything that is not a letter or digit. */
    public static String normalize(String in) {
        if (in == null) return "";
        String s = toLatinDigits(in).replaceAll(DIACRITICS, "");
        StringBuilder sb = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case 'أ': case 'إ': case 'آ': case 'ٱ': case 'ٲ': case 'ٳ':
                    sb.append('ا'); break;
                case 'ى': case 'ئ':
                    sb.append('ي'); break;
                case 'ؤ':
                    sb.append('و'); break;
                case 'ة':
                    sb.append('ه'); break;
                case 'گ':
                    sb.append('ك'); break;
                case 'ڤ':
                    sb.append('ف'); break;
                case 'پ':
                    sb.append('ب'); break;
                case 'چ':
                    sb.append('ج'); break;
                default:
                    sb.append(Character.toLowerCase(c));
            }
        }
        StringBuilder out = new StringBuilder(sb.length());
        for (int i = 0; i < sb.length(); i++) {
            char c = sb.charAt(i);
            out.append(Character.isLetterOrDigit(c) ? c : ' ');
        }
        return out.toString().replaceAll("\\s+", " ").trim();
    }

    /** True when any keyword appears inside the already-normalised text. */
    public static boolean hasAny(String normalized, String... keywords) {
        for (String k : keywords) {
            String nk = normalize(k);
            if (!nk.isEmpty() && normalized.contains(nk)) return true;
        }
        return false;
    }

    /** True when the word appears as a whole word in the already-normalised text. */
    public static boolean hasWord(String normalized, String word) {
        String nw = normalize(word);
        if (nw.isEmpty()) return false;
        for (String t : normalized.split(" ")) {
            if (t.equals(nw)) return true;
        }
        return false;
    }

    public static String toLatinDigits(String in) {
        StringBuilder sb = new StringBuilder(in.length());
        for (int i = 0; i < in.length(); i++) {
            char c = in.charAt(i);
            if (c >= '\u0660' && c <= '\u0669') sb.append((char) ('0' + (c - '\u0660')));
            else if (c >= '\u06F0' && c <= '\u06F9') sb.append((char) ('0' + (c - '\u06F0')));
            else sb.append(c);
        }
        return sb.toString();
    }

    public static String arabicDigits(String in) {
        if (in == null) return "";
        StringBuilder sb = new StringBuilder(in.length());
        for (int i = 0; i < in.length(); i++) {
            char c = in.charAt(i);
            if (c >= '0' && c <= '9') sb.append((char) ('\u0660' + (c - '0')));
            else sb.append(c);
        }
        return sb.toString();
    }

    public static String arabicDigits(int value) {
        return arabicDigits(Integer.toString(value));
    }
}
