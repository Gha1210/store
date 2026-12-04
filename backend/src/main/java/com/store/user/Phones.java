package com.store.user;

/** Stores every phone number in one format: 07XXXXXXXX. */
public final class Phones {
    private Phones() {}

    public static String normalize(String raw) {
        if (raw == null) return "";
        // Arabic phone keyboards type ٠١٢٣ (U+0660..) or ۰۱۲۳ (U+06F0..): turn them into 0123.
        StringBuilder sb = new StringBuilder(raw.length());
        for (char c : raw.toCharArray()) {
            if (c >= '٠' && c <= '٩') sb.append((char) ('0' + (c - '٠')));
            else if (c >= '۰' && c <= '۹') sb.append((char) ('0' + (c - '۰')));
            else sb.append(c);
        }
        // spaces (incl. no-break), dashes, dots, brackets and invisible direction marks
        String p = sb.toString().replaceAll("[\\s\\u00A0\\u200E\\u200F\\u202A-\\u202E\\-.()]", "");
        if (p.startsWith("+962")) p = "0" + p.substring(4);
        else if (p.startsWith("00962")) p = "0" + p.substring(5);
        else if (p.startsWith("962") && p.length() == 12) p = "0" + p.substring(3);
        else if (p.startsWith("7") && p.length() == 9) p = "0" + p;   // 79XXXXXXX without the leading 0
        return p;
    }
}
