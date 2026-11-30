package com.store.user;

/** Stores every phone number in one format: 07XXXXXXXX. */
public final class Phones {
    private Phones() {}

    public static String normalize(String raw) {
        if (raw == null) return "";
        String p = raw.replaceAll("[\\s\\-()]", "");
        if (p.startsWith("+962")) p = "0" + p.substring(4);
        else if (p.startsWith("00962")) p = "0" + p.substring(5);
        else if (p.startsWith("962") && p.length() == 12) p = "0" + p.substring(3);
        return p;
    }
}
