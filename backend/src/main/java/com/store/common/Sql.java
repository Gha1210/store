package com.store.common;

import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.jdbc.support.GeneratedKeyHolder;

/** Small helpers for the MySQL / MariaDB dialect. */
public final class Sql {
    private Sql() {}

    /**
     * Jordan has kept UTC+3 all year since 2022. Timestamps are stored in UTC, and the shared hosting database
     * may have no named time-zone tables, so SQL converts with this fixed offset instead of 'Asia/Amman'.
     */
    public static final String AMMAN_OFFSET = "'+03:00'";

    /** Runs an INSERT and returns the AUTO_INCREMENT id it created (MySQL has no INSERT ... RETURNING). */
    public static long insert(NamedParameterJdbcTemplate jdbc, String sql, SqlParameterSource params) {
        GeneratedKeyHolder keys = new GeneratedKeyHolder();
        jdbc.update(sql, params, keys, new String[] {"id"});
        Number id = keys.getKey();
        if (id == null) throw new IllegalStateException("insert returned no id");
        return id.longValue();
    }
}
