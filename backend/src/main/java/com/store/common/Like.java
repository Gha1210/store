package com.store.common;

/** Builds a "contains" pattern for SQL LIKE / ILIKE, so a typed % or _ is searched for literally. */
public final class Like {
    private Like() {}

    /** null when the search is empty; otherwise %text% with \, % and _ escaped (Postgres' default escape is \). */
    public static String contains(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String t = raw.trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
        return "%" + t + "%";
    }
}
