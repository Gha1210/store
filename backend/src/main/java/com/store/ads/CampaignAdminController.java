package com.store.ads;

import com.store.common.AuditLog;
import com.store.security.AuthUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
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
 * Facebook / Instagram campaigns, entered by hand (v1). Orders can point at a campaign; the list shows how
 * many orders each one brought and what it cost per order. Cost feeds the dashboard (spread over its days).
 */
@RestController
@RequestMapping("/api/admin/campaigns")
public class CampaignAdminController {

    public record Campaign(Long id, String platform, String name, LocalDate startDate, LocalDate endDate,
                           BigDecimal cost, int messagesCount, int commentsCount, Instant createdAt,
                           long orders, long delivered, BigDecimal deliveredMargin, BigDecimal costPerOrder) {}

    public record CampaignRequest(@NotNull @Pattern(regexp = "FACEBOOK|INSTAGRAM") String platform,
                                  @NotBlank @Size(max = 160) String name,
                                  @NotNull LocalDate startDate,
                                  LocalDate endDate,
                                  @NotNull @DecimalMin("0.00") @Digits(integer = 8, fraction = 2) BigDecimal cost,
                                  @Min(0) @Max(10_000_000) Integer messagesCount,
                                  @Min(0) @Max(10_000_000) Integer commentsCount) {}

    private static final String SELECT = """
        SELECT c.*,
               COUNT(o.id) AS orders,
               COUNT(o.id) FILTER (WHERE o.status = 'DELIVERED') AS delivered,
               COALESCE((SELECT SUM((i.unit_sale_price - i.unit_wholesale_price) * i.qty)
                         FROM order_items i JOIN orders d ON d.id = i.order_id
                         WHERE d.ad_campaign_id = c.id AND d.status = 'DELIVERED' AND d.deleted_at IS NULL), 0) AS margin
        FROM ad_campaigns c
        LEFT JOIN orders o ON o.ad_campaign_id = c.id AND o.deleted_at IS NULL
        """;

    private final NamedParameterJdbcTemplate jdbc;
    private final AuditLog audit;

    public CampaignAdminController(NamedParameterJdbcTemplate jdbc, AuditLog audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    @GetMapping
    public List<Campaign> list() {
        return jdbc.query(SELECT + " GROUP BY c.id ORDER BY c.start_date DESC, c.id DESC", new MapSqlParameterSource(), this::row);
    }

    @GetMapping("/{id}")
    public Campaign get(@PathVariable Long id) {
        return jdbc.query(SELECT + " WHERE c.id = :id GROUP BY c.id", new MapSqlParameterSource("id", id), this::row)
            .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "الحملة غير موجودة"));
    }

    @PostMapping
    @Transactional
    public Campaign create(@Valid @RequestBody CampaignRequest r, @AuthenticationPrincipal AuthUser admin) {
        check(r);
        Long id = jdbc.queryForObject("""
            INSERT INTO ad_campaigns (platform, name, start_date, end_date, cost, messages_count, comments_count, created_by)
            VALUES (:p, :n, :s, :e, :c, :m, :k, :u) RETURNING id
            """, params(r).addValue("u", admin.id()), Long.class);
        audit.record(admin.id(), "CAMPAIGN_CREATED", "ad_campaign", id, Map.of("name", r.name().trim()));
        return get(id);
    }

    @PutMapping("/{id}")
    @Transactional
    public Campaign update(@PathVariable Long id, @Valid @RequestBody CampaignRequest r, @AuthenticationPrincipal AuthUser admin) {
        get(id);
        check(r);
        jdbc.update("""
            UPDATE ad_campaigns SET platform = :p, name = :n, start_date = :s, end_date = :e, cost = :c,
                   messages_count = :m, comments_count = :k
            WHERE id = :id
            """, params(r).addValue("id", id));
        audit.record(admin.id(), "CAMPAIGN_UPDATED", "ad_campaign", id, Map.of("name", r.name().trim(), "cost", r.cost()));
        return get(id);
    }

    /** Only a campaign with no orders can be deleted; otherwise those orders would lose their attribution. */
    @PostMapping("/{id}/delete")
    @Transactional
    public Map<String, Boolean> delete(@PathVariable Long id, @AuthenticationPrincipal AuthUser admin) {
        Campaign c = get(id);
        Integer linked = jdbc.queryForObject("SELECT COUNT(*) FROM orders WHERE ad_campaign_id = :id",
            new MapSqlParameterSource("id", id), Integer.class);
        if (linked != null && linked > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "لا يمكن حذف حملة مرتبطة بطلبات (" + linked + "). عدّل التكلفة أو تاريخ النهاية بدلاً من ذلك.");
        }
        jdbc.update("DELETE FROM ad_campaigns WHERE id = :id", new MapSqlParameterSource("id", id));
        audit.record(admin.id(), "CAMPAIGN_DELETED", "ad_campaign", id, Map.of("name", c.name(), "cost", c.cost()));
        return Map.of("deleted", true);
    }

    private static void check(CampaignRequest r) {
        if (r.endDate() != null && r.endDate().isBefore(r.startDate())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "تاريخ نهاية الحملة قبل بدايتها");
        }
    }

    private static MapSqlParameterSource params(CampaignRequest r) {
        return new MapSqlParameterSource().addValue("p", r.platform()).addValue("n", r.name().trim())
            .addValue("s", r.startDate()).addValue("e", r.endDate()).addValue("c", r.cost())
            .addValue("m", r.messagesCount() == null ? 0 : r.messagesCount())
            .addValue("k", r.commentsCount() == null ? 0 : r.commentsCount());
    }

    private Campaign row(ResultSet rs, int i) throws SQLException {
        long orders = rs.getLong("orders");
        BigDecimal cost = rs.getBigDecimal("cost");
        return new Campaign(rs.getLong("id"), rs.getString("platform"), rs.getString("name"),
            rs.getObject("start_date", LocalDate.class), rs.getObject("end_date", LocalDate.class), cost,
            rs.getInt("messages_count"), rs.getInt("comments_count"), rs.getTimestamp("created_at").toInstant(),
            orders, rs.getLong("delivered"), rs.getBigDecimal("margin").setScale(2, RoundingMode.HALF_UP),
            orders == 0 ? null : cost.divide(BigDecimal.valueOf(orders), 2, RoundingMode.HALF_UP));
    }
}
