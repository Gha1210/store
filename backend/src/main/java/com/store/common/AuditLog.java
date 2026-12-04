package com.store.common;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

/** Writes one audit_logs row. Call it inside the transaction of the action it records. */
@Component
public class AuditLog {

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper json;

    public AuditLog(NamedParameterJdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    public void record(Long actorId, String action, String entity, Long entityId, Map<String, ?> details) {
        String body;
        try {
            body = details == null ? null : json.writeValueAsString(details);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
        jdbc.update("""
            INSERT INTO audit_logs (actor_id, action, entity, entity_id, details)
            VALUES (:actor, :action, :entity, :entityId, CAST(:details AS JSONB))
            """, new MapSqlParameterSource()
            .addValue("actor", actorId).addValue("action", action).addValue("entity", entity)
            .addValue("entityId", entityId).addValue("details", body));
    }
}
