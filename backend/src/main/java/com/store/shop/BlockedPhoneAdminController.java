package com.store.shop;

import com.store.common.AuditLog;
import com.store.security.AuthUser;
import com.store.user.Phones;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * Phones that may not order on the website. Blocking also blocks a customer account with that phone
 * (it is logged out on its next request); unblocking re-opens it. Staff can still enter orders for the
 * number by hand, e.g. after a phone call.
 */
@RestController
@RequestMapping("/api/admin/blocked-phones")
public class BlockedPhoneAdminController {

    public record BlockRequest(@NotBlank @Size(max = 20) String phone, @Size(max = 500) String reason) {}

    public record BlockedPhone(String phone, String reason, String blockedByName, Instant createdAt,
                               String lastCustomerName, long websiteOrders) {}

    private final NamedParameterJdbcTemplate jdbc;
    private final AuditLog audit;

    public BlockedPhoneAdminController(NamedParameterJdbcTemplate jdbc, AuditLog audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    @GetMapping
    public List<BlockedPhone> list() {
        return jdbc.query("""
            SELECT b.phone, b.reason, b.created_at, u.full_name AS blocked_by_name,
                   (SELECT o.customer_name FROM orders o WHERE o.phone = b.phone ORDER BY o.created_at DESC LIMIT 1)
                       AS last_name,
                   (SELECT COUNT(*) FROM orders o WHERE o.phone = b.phone AND o.source = 'WEBSITE') AS website_orders
            FROM blocked_phones b LEFT JOIN users u ON u.id = b.blocked_by
            ORDER BY b.created_at DESC
            """, (rs, n) -> new BlockedPhone(rs.getString("phone"), rs.getString("reason"),
                rs.getString("blocked_by_name"), rs.getTimestamp("created_at").toInstant(),
                rs.getString("last_name"), rs.getLong("website_orders")));
    }

    @PostMapping
    @Transactional
    public List<BlockedPhone> block(@Valid @RequestBody BlockRequest r, @AuthenticationPrincipal AuthUser admin) {
        String phone = Phones.normalize(r.phone());
        if (!phone.matches("07\\d{8}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "رقم الهاتف يجب أن يكون بصيغة 07XXXXXXXX");
        }
        Integer staff = jdbc.queryForObject("""
            SELECT COUNT(*) FROM users WHERE phone = :p AND role IN ('ADMIN', 'EMPLOYEE') AND deleted_at IS NULL
            """, new MapSqlParameterSource("p", phone), Integer.class);
        if (staff != null && staff > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "هذا رقم موظف. أوقف حسابه من صفحة الموظفين.");
        }
        String reason = r.reason() == null || r.reason().isBlank() ? null : r.reason().trim();
        jdbc.update("""
            INSERT INTO blocked_phones (phone, reason, blocked_by) VALUES (:p, :r, :u)
            ON CONFLICT (phone) DO UPDATE SET reason = EXCLUDED.reason
            """, new MapSqlParameterSource().addValue("p", phone).addValue("r", reason).addValue("u", admin.id()));
        jdbc.update("""
            UPDATE users SET status = 'BLOCKED' WHERE phone = :p AND role = 'CUSTOMER' AND status = 'ACTIVE'
            """, new MapSqlParameterSource("p", phone));
        audit.record(admin.id(), "PHONE_BLOCKED", "blocked_phones", null,
            reason == null ? Map.of("phone", phone) : Map.of("phone", phone, "reason", reason));
        return list();
    }

    @DeleteMapping("/{phone}")
    @Transactional
    public List<BlockedPhone> unblock(@PathVariable String phone, @AuthenticationPrincipal AuthUser admin) {
        String p = Phones.normalize(phone);
        int n = jdbc.update("DELETE FROM blocked_phones WHERE phone = :p", new MapSqlParameterSource("p", p));
        if (n == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "هذا الرقم غير محظور");
        jdbc.update("""
            UPDATE users SET status = 'ACTIVE' WHERE phone = :p AND role = 'CUSTOMER' AND status = 'BLOCKED'
            """, new MapSqlParameterSource("p", p));
        audit.record(admin.id(), "PHONE_UNBLOCKED", "blocked_phones", null, Map.of("phone", p));
        return list();
    }
}
