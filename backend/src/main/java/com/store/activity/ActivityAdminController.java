package com.store.activity;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.store.common.Like;
import java.sql.Types;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * "Who did what": one read-only feed, newest first, built from every history the store already keeps:
 * audit_logs, order_status_history (order created / status moves), manual stock changes and restocks,
 * and employees' delete requests. Admin only. Nothing here can be edited or deleted.
 */
@RestController
@RequestMapping("/api/admin/activity")
public class ActivityAdminController {

    public record Entry(String key, Instant at, Long actorId, String actorName, String actorRole, String action,
                       String group, String entity, Long entityId, String label, JsonNode details) {}

    public record EntryPage(List<Entry> items, long total, int page, int size) {}

    public record Actor(Long id, String name, String role, boolean deleted) {}

    static final List<String> GROUPS = List.of("orders", "stock", "money", "team", "customers", "settings");

    private static final String FEED = """
        WITH raw AS (
            SELECT CONCAT('a', a.id) AS `key`, a.created_at AS at, a.actor_id, a.action, a.entity, a.entity_id,
                   CONVERT(a.details USING utf8mb4) COLLATE utf8mb4_unicode_ci AS details
            FROM audit_logs a
            UNION ALL
            SELECT CONCAT('h', h.id), h.changed_at, h.changed_by,
                   CASE WHEN h.from_status IS NULL THEN 'ORDER_CREATED' ELSE 'ORDER_STATUS' END, 'order', h.order_id,
                   CONVERT(JSON_OBJECT('from', h.from_status, 'to', h.to_status, 'note', h.note) USING utf8mb4) COLLATE utf8mb4_unicode_ci
            FROM order_status_history h
            UNION ALL
            SELECT CONCAT('m', m.id), m.created_at, m.created_by,
                   CASE m.reason WHEN 'RESTOCK' THEN 'STOCK_RESTOCK' ELSE 'STOCK_ADJUST' END, 'product', v.product_id,
                   CONVERT(JSON_OBJECT('color', v.color, 'size', v.size, 'delta', m.delta, 'note', m.note) USING utf8mb4) COLLATE utf8mb4_unicode_ci
            FROM stock_movements m JOIN product_variants v ON v.id = m.variant_id
            WHERE m.reason IN ('RESTOCK', 'MANUAL_ADJUST')
            UNION ALL
            SELECT CONCAT('r', r.id), r.created_at, r.requested_by, 'DELETE_REQUESTED', 'order', r.order_id,
                   CONVERT(JSON_OBJECT('reason', r.reason) USING utf8mb4) COLLATE utf8mb4_unicode_ci
            FROM approval_requests r
        ), feed AS (
            SELECT raw.*,
                   CASE
                     WHEN action LIKE 'ORDER\\_%' OR action LIKE 'APPROVAL\\_%' OR action = 'DELETE_REQUESTED' THEN 'orders'
                     WHEN action LIKE 'PRODUCT\\_%' OR action LIKE 'VARIANT\\_%' OR action LIKE 'STOCK\\_%' THEN 'stock'
                     WHEN action LIKE 'CASH\\_%' OR action = 'SALARY_PAID' OR action LIKE 'CAMPAIGN\\_%' THEN 'money'
                     WHEN action LIKE 'EMPLOYEE\\_%' OR action LIKE 'LEAVE\\_%' OR action LIKE 'ADMIN\\_%' THEN 'team'
                     WHEN action LIKE 'PHONE\\_%' OR action LIKE 'CUSTOMER\\_%' THEN 'customers'
                     ELSE 'settings'
                   END AS grp,
                   CASE raw.entity
                     WHEN 'order' THEN o.order_no
                     WHEN 'product' THEN p.name
                     WHEN 'user' THEN t.full_name
                     WHEN 'ad_campaign' THEN c.name
                   END AS label,
                   u.full_name AS actor_name, u.role AS actor_role
            FROM raw
            LEFT JOIN users u ON u.id = raw.actor_id
            LEFT JOIN orders o ON raw.entity = 'order' AND o.id = raw.entity_id
            LEFT JOIN products p ON raw.entity = 'product' AND p.id = raw.entity_id
            LEFT JOIN users t ON raw.entity = 'user' AND t.id = raw.entity_id
            LEFT JOIN ad_campaigns c ON raw.entity = 'ad_campaign' AND c.id = raw.entity_id
        )
        """;

    private static final String WHERE = """
        WHERE (:grp IS NULL OR f.grp = :grp)
          AND (:actor IS NULL
               OR (:actor = 0 AND f.actor_id IS NULL)
               OR f.actor_id = :actor)
          AND (CAST(:from AS DATE) IS NULL OR f.at >= CONVERT_TZ(CAST(:from AS DATETIME), '+03:00', '+00:00'))
          AND (CAST(:to AS DATE) IS NULL OR f.at < CONVERT_TZ(CAST(:to AS DATETIME) + INTERVAL 1 DAY, '+03:00', '+00:00'))
          AND (:q IS NULL OR f.label LIKE :q OR f.details LIKE :q)
        """;

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper json;

    public ActivityAdminController(NamedParameterJdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /** actor = a user id, or 0 for things nobody on the team did (website orders, the system). */
    @GetMapping
    public EntryPage list(@RequestParam(required = false) String group,
                          @RequestParam(required = false) Long actor,
                          @RequestParam(required = false) LocalDate from,
                          @RequestParam(required = false) LocalDate to,
                          @RequestParam(required = false) String q,
                          @RequestParam(defaultValue = "0") int page,
                          @RequestParam(defaultValue = "50") int size) {
        String g = group == null || group.isBlank() ? null : group.trim();
        if (g != null && !GROUPS.contains(g)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "نوع غير معروف");
        int s = Math.min(Math.max(size, 1), 100);
        int p = Math.max(page, 0);
        var params = new MapSqlParameterSource()
            .addValue("grp", g, Types.VARCHAR)
            .addValue("actor", actor, Types.BIGINT)
            .addValue("from", from, Types.DATE)
            .addValue("to", to, Types.DATE)
            .addValue("q", Like.contains(q), Types.VARCHAR)
            .addValue("limit", s).addValue("offset", (long) p * s);
        Long total = jdbc.queryForObject(FEED + "SELECT COUNT(*) FROM feed f " + WHERE, params, Long.class);
        List<Entry> items = jdbc.query(FEED + "SELECT * FROM feed f " + WHERE
            + " ORDER BY f.at DESC, f.`key` DESC LIMIT :limit OFFSET :offset", params, (rs, n) -> new Entry(
                rs.getString("key"), rs.getTimestamp("at").toInstant(), rs.getObject("actor_id", Long.class),
                rs.getString("actor_name"), rs.getString("actor_role"), rs.getString("action"), rs.getString("grp"),
                rs.getString("entity"), rs.getObject("entity_id", Long.class), rs.getString("label"),
                parse(rs.getString("details"))));
        return new EntryPage(items, total == null ? 0 : total, p, s);
    }

    /** Everyone who can appear as "who": admins and employees, deleted ones too (their old actions stay). */
    @GetMapping("/actors")
    public List<Actor> actors() {
        return jdbc.query("""
            SELECT id, full_name, role, deleted_at IS NOT NULL AS deleted FROM users
            WHERE role IN ('ADMIN', 'EMPLOYEE') ORDER BY deleted_at IS NOT NULL, role, full_name
            """, (rs, n) -> new Actor(rs.getLong("id"), rs.getString("full_name"), rs.getString("role"),
                rs.getBoolean("deleted")));
    }

    private JsonNode parse(String text) {
        if (text == null) return null;
        try {
            JsonNode node = json.readTree(text);
            // JSON_OBJECT keeps empty fields as null; drop them so the page only shows what was filled in
            if (node instanceof com.fasterxml.jackson.databind.node.ObjectNode o) {
                o.properties().removeIf(e -> e.getValue().isNull());
            }
            return node;
        } catch (Exception e) {
            return null;
        }
    }
}
