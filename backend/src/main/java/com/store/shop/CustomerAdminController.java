package com.store.shop;

import com.store.auth.LoginThrottle;
import com.store.common.AuditLog;
import com.store.common.Like;
import com.store.security.AuthUser;
import com.store.user.Phones;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * Customers, one row per phone number: everyone who has ordered (website or entered by staff) plus every
 * website account, even one that never ordered. Admin only. Blocking uses /api/admin/blocked-phones.
 */
@RestController
@RequestMapping("/api/admin/customers")
public class CustomerAdminController {

    public record Customer(String phone, String name, Long accountId, String accountStatus, Instant joinedAt,
                           long orders, long open, long delivered, long returned, long cancelled,
                           BigDecimal spent, Instant lastOrderAt, boolean blocked) {}

    public record CustomerPage(List<Customer> items, long total, int page, int size) {}

    public record PasswordReset(@NotBlank @Size(min = 8, max = 72) String password) {}

    private static final List<String> FILTERS = List.of("account", "open", "returns", "blocked");

    /** Orders grouped by phone, joined with customer accounts by phone. */
    private static final String CUSTOMERS = """
        WITH o AS (
            SELECT phone,
                   SUBSTRING_INDEX(GROUP_CONCAT(customer_name ORDER BY created_at DESC SEPARATOR '\u001f'), '\u001f', 1)
                       AS last_name,
                   COUNT(*) AS orders,
                   COUNT(CASE WHEN status IN ('PENDING_PAYMENT', 'PREPARING', 'SHIPPED') THEN 1 END) AS open,
                   COUNT(CASE WHEN status = 'DELIVERED' THEN 1 END) AS delivered,
                   COUNT(CASE WHEN status IN ('RETURNED', 'REFUSED') THEN 1 END) AS returned,
                   COUNT(CASE WHEN status = 'CANCELLED' THEN 1 END) AS cancelled,
                   COALESCE(SUM(CASE WHEN status = 'DELIVERED' THEN grand_total END), 0) AS spent,
                   MAX(created_at) AS last_order_at
            FROM orders WHERE deleted_at IS NULL GROUP BY phone
        ), a AS (
            SELECT id, phone, full_name, status, created_at FROM users
            WHERE role = 'CUSTOMER' AND deleted_at IS NULL
        ), c AS (
            SELECT COALESCE(a.phone, o.phone) AS phone, COALESCE(a.full_name, o.last_name) AS name,
                   o.last_name, a.id AS account_id, a.status AS account_status, a.created_at AS joined_at,
                   COALESCE(o.orders, 0) AS orders, COALESCE(o.open, 0) AS open,
                   COALESCE(o.delivered, 0) AS delivered, COALESCE(o.returned, 0) AS returned,
                   COALESCE(o.cancelled, 0) AS cancelled, COALESCE(o.spent, 0) AS spent, o.last_order_at,
                   EXISTS (SELECT 1 FROM blocked_phones b WHERE b.phone = COALESCE(a.phone, o.phone)) AS blocked
            FROM o LEFT JOIN a ON a.phone = o.phone
            UNION ALL                       -- MySQL has no FULL JOIN: add the accounts that have no orders
            SELECT a.phone, a.full_name, NULL, a.id, a.status, a.created_at, 0, 0, 0, 0, 0, 0, NULL,
                   EXISTS (SELECT 1 FROM blocked_phones b WHERE b.phone = a.phone)
            FROM a WHERE NOT EXISTS (SELECT 1 FROM o WHERE o.phone = a.phone)
        )
        """;

    private static final String WHERE = """
        WHERE (:q IS NULL OR c.name LIKE :q OR c.last_name LIKE :q
               OR c.phone LIKE :qPhone)
          AND (:filter IS NULL
               OR (:filter = 'account' AND c.account_id IS NOT NULL)
               OR (:filter = 'open' AND c.open > 0)
               OR (:filter = 'returns' AND c.returned > 0)
               OR (:filter = 'blocked' AND c.blocked))
        """;

    private final NamedParameterJdbcTemplate jdbc;
    private final PasswordEncoder encoder;
    private final AuditLog audit;
    private final LoginThrottle throttle;

    public CustomerAdminController(NamedParameterJdbcTemplate jdbc, PasswordEncoder encoder, AuditLog audit,
                                   LoginThrottle throttle) {
        this.jdbc = jdbc;
        this.encoder = encoder;
        this.audit = audit;
        this.throttle = throttle;
    }

    @GetMapping
    public CustomerPage list(@RequestParam(required = false) String q,
                             @RequestParam(required = false) String filter,
                             @RequestParam(defaultValue = "0") int page,
                             @RequestParam(defaultValue = "25") int size) {
        String f = filter == null || filter.isBlank() ? null : filter.trim();
        if (f != null && !FILTERS.contains(f)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "فلتر غير معروف");
        int s = Math.min(Math.max(size, 1), 100);
        int p = Math.max(page, 0);
        String qTrim = q == null ? "" : q.trim();
        var params = new MapSqlParameterSource()
            .addValue("q", Like.contains(qTrim), Types.VARCHAR)
            .addValue("qPhone", Like.contains(Phones.normalize(qTrim)), Types.VARCHAR)
            .addValue("filter", f, Types.VARCHAR)
            .addValue("limit", s).addValue("offset", (long) p * s);
        Long total = jdbc.queryForObject(CUSTOMERS + "SELECT COUNT(*) FROM c " + WHERE, params, Long.class);
        List<Customer> items = jdbc.query(CUSTOMERS + "SELECT * FROM c " + WHERE + """
            ORDER BY GREATEST(COALESCE(c.last_order_at, c.joined_at), COALESCE(c.joined_at, c.last_order_at)) DESC, c.phone
            LIMIT :limit OFFSET :offset
            """, params, CustomerAdminController::row);
        return new CustomerPage(items, total == null ? 0 : total, p, s);
    }

    /** For a customer who forgot her password and asked on WhatsApp. The admin tells her the new one. */
    @PostMapping("/{id}/password")
    @Transactional
    public Map<String, Boolean> resetPassword(@PathVariable Long id, @Valid @RequestBody PasswordReset r,
                                              @AuthenticationPrincipal AuthUser admin) {
        List<String> phone = jdbc.queryForList("""
            SELECT phone FROM users WHERE id = :id AND role = 'CUSTOMER' AND deleted_at IS NULL
            """, new MapSqlParameterSource("id", id), String.class);
        if (phone.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "حساب الزبونة غير موجود");
        jdbc.update("UPDATE users SET password_hash = :h WHERE id = :id",
            new MapSqlParameterSource().addValue("h", encoder.encode(r.password())).addValue("id", id));
        throttle.reset(phone.get(0));
        audit.record(admin.id(), "CUSTOMER_PASSWORD_RESET", "user", id, Map.of("phone", phone.get(0)));
        return Map.of("ok", true);
    }

    private static Customer row(ResultSet rs, int n) throws SQLException {
        Long accountId = rs.getObject("account_id", Long.class);
        return new Customer(rs.getString("phone"), rs.getString("name"), accountId,
            rs.getString("account_status"), instant(rs.getTimestamp("joined_at")),
            rs.getLong("orders"), rs.getLong("open"), rs.getLong("delivered"), rs.getLong("returned"),
            rs.getLong("cancelled"), rs.getBigDecimal("spent"), instant(rs.getTimestamp("last_order_at")),
            rs.getBoolean("blocked"));
    }

    private static Instant instant(Timestamp t) {
        return t == null ? null : t.toInstant();
    }
}
