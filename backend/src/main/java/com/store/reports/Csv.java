package com.store.reports;

import java.nio.charset.StandardCharsets;
import java.util.List;

/**
 * CSV that Excel opens correctly: UTF-8 with a BOM (so Arabic shows), every cell quoted. Cells that would
 * start a formula (= + - @) get a leading apostrophe, so a customer's name or note can never run as a formula.
 */
final class Csv {
    private final StringBuilder sb = new StringBuilder("﻿");

    Csv row(Object... cells) {
        for (int i = 0; i < cells.length; i++) {
            if (i > 0) sb.append(',');
            sb.append(cell(cells[i]));
        }
        sb.append("\r\n");
        return this;
    }

    Csv row(List<?> cells) {
        return row(cells.toArray());
    }

    /** Keeps the leading 0 of a phone number: Excel would read 0790000000 as a number and drop it. */
    static Object phone(String p) {
        return new Raw("=\"" + p.replaceAll("[^0-9~]", "") + "\"");
    }

    record Raw(String value) {}

    private static String cell(Object v) {
        if (v == null) return "";
        if (v instanceof Raw r) return r.value();
        if (v instanceof Number n) return n.toString();
        String s = v.toString().replace("\r\n", "\n");
        if (!s.isEmpty() && "=+-@\t".indexOf(s.charAt(0)) >= 0) s = "'" + s;
        return "\"" + s.replace("\"", "\"\"") + "\"";
    }

    byte[] bytes() {
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }
}
