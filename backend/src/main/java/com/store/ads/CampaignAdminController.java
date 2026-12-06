package com.store.ads;

import com.store.common.Sql;
import com.store.common.AuditLog;
import com.store.finance.FinanceService;
import com.store.finance.MoneySql;
import com.store.security.AuthUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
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
 * many orders each one brought and what it cost per order. Spend feeds the dashboard and the cash box day by day.
 */
@RestController
@RequestMapping("/api/admin/campaigns")
public class CampaignAdminController {

    /**
     * budgetType DAILY: dailyBudget is spent every day it runs (open-ended allowed, like Meta's daily budget).
     * budgetType TOTAL: cost is the whole campaign's budget, spread over its days; it needs an end date.
     * totalCost is null for a daily campaign with no end date. spentToDate counts days up to today.
     */
    public record Campaign(Long id, String platform, String name, String budgetType, BigDecimal dailyBudget,
                           LocalDate startDate, LocalDate endDate, Long days, BigDecimal totalCost, BigDecimal spentToDate,
                           int messagesCount, int commentsCount, Instant createdAt,
                           long orders, long delivered, BigDecimal deliveredMargin, BigDecimal costPerOrder) {}

    public record CampaignRequest(@NotNull @Pattern(regexp = "FACEBOOK|INSTAGRAM") String platform,
                                  @NotBlank @Size(max = 160) String name,
                                  @Pattern(regexp = "DAILY|TOTAL") String budgetType,
                                  @NotNull LocalDate startDate,
                                  LocalDate endDate,
                                  @DecimalMin("0.00") @Digits(integer = 8, fraction = 2) BigDecimal cost,
                                  @DecimalMin("0.00") @Digits(integer = 8, fraction = 2) BigDecimal dailyBudget,
                                  @Min(0) @Max(10_000_000) Integer messagesCount,
                                  @Min(0) @Max(10_000_000) Integer commentsCount) {}

    private static final String SELECT = "WITH " + MoneySql.CAMPAIGN_DAYS + "\n" + """
        SELECT c.*,
               (SELECT d.rate * GREATEST(0, DATEDIFF(LEAST(d.last_day, CAST(:today AS DATE)), d.start_date) + 1)
                FROM campaign_days d WHERE d.id = c.id) AS spent,
               COUNT(o.id) AS orders,
               COUNT(CASE WHEN o.status = 'DELIVERED' THEN o.id END) AS delivered,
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
        return jdbc.query(SELECT + " GROUP BY c.id ORDER BY c.start_date DESC, c.id DESC", today(), this::row);
    }

    @GetMapping("/{id}")
    public Campaign get(@PathVariable Long id) {
        return jdbc.query(SELECT + " WHERE c.id = :id GROUP BY c.id", today().addValue("id", id), this::row)
            .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "الحملة غير موجودة"));
    }

    @PostMapping
    @Transactional
    public Campaign create(@Valid @RequestBody CampaignRequest r, @AuthenticationPrincipal AuthUser admin) {
        check(r);
        Long id = Sql.insert(jdbc, """
            INSERT INTO ad_campaigns (platform, name, budget_type, daily_budget, start_date, end_date, cost,
                                      messages_count, comments_count, created_by)
            VALUES (:p, :n, :bt, :db, :s, :e, :c, :m, :k, :u)
            """, params(r).addValue("u", admin.id()));
        audit.record(admin.id(), "CAMPAIGN_CREATED", "ad_campaign", id, Map.of("name", r.name().trim()));
        return get(id);
    }

    @PutMapping("/{id}")
    @Transactional
    public Campaign update(@PathVariable Long id, @Valid @RequestBody CampaignRequest r, @AuthenticationPrincipal AuthUser admin) {
        get(id);
        check(r);
        jdbc.update("""
            UPDATE ad_campaigns SET platform = :p, name = :n, budget_type = :bt, daily_budget = :db,
                   start_date = :s, end_date = :e, cost = :c, messages_count = :m, comments_count = :k
            WHERE id = :id
            """, params(r).addValue("id", id));
        audit.record(admin.id(), "CAMPAIGN_UPDATED", "ad_campaign", id, Map.of("name", r.name().trim(), "budgetType", type(r), "cost", cost(r)));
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
        audit.record(admin.id(), "CAMPAIGN_DELETED", "ad_campaign", id, Map.of("name", c.name(), "spent", c.spentToDate()));
        return Map.of("deleted", true);
    }

    private static void check(CampaignRequest r) {
        if (r.endDate() != null && r.endDate().isBefore(r.startDate())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "تاريخ نهاية الحملة قبل بدايتها");
        }
        if (type(r).equals("DAILY")) {
            if (r.dailyBudget() == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "أدخل الميزانية اليومية");
        } else {
            if (r.cost() == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "أدخل ميزانية الحملة كاملة");
            if (r.endDate() == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "ميزانية الحملة كاملة تحتاج تاريخ نهاية. للحملة المفتوحة اختر ميزانية يومية.");
            }
        }
    }

    private static String type(CampaignRequest r) {
        return r.budgetType() == null ? "TOTAL" : r.budgetType();
    }

    /** What gets stored in `cost`: the whole budget. A daily campaign with no end date stores 0 (worked out live). */
    private static BigDecimal cost(CampaignRequest r) {
        if (!type(r).equals("DAILY")) return r.cost();
        if (r.endDate() == null) return BigDecimal.ZERO;
        return r.dailyBudget().multiply(BigDecimal.valueOf(ChronoUnit.DAYS.between(r.startDate(), r.endDate()) + 1));
    }

    private static MapSqlParameterSource params(CampaignRequest r) {
        boolean daily = type(r).equals("DAILY");
        return new MapSqlParameterSource().addValue("p", r.platform()).addValue("n", r.name().trim())
            .addValue("bt", type(r)).addValue("db", daily ? r.dailyBudget() : null)
            .addValue("s", r.startDate()).addValue("e", r.endDate()).addValue("c", cost(r))
            .addValue("m", r.messagesCount() == null ? 0 : r.messagesCount())
            .addValue("k", r.commentsCount() == null ? 0 : r.commentsCount());
    }

    private static MapSqlParameterSource today() {
        return new MapSqlParameterSource("today", FinanceService.today());
    }

    private Campaign row(ResultSet rs, int i) throws SQLException {
        long orders = rs.getLong("orders");
        boolean daily = rs.getString("budget_type").equals("DAILY");
        LocalDate start = rs.getObject("start_date", LocalDate.class), end = rs.getObject("end_date", LocalDate.class);
        Long days = end == null ? null : ChronoUnit.DAYS.between(start, end) + 1;
        BigDecimal total = daily && end == null ? null : money(rs.getBigDecimal("cost"));
        BigDecimal spent = money(rs.getBigDecimal("spent"));
        return new Campaign(rs.getLong("id"), rs.getString("platform"), rs.getString("name"), rs.getString("budget_type"),
            rs.getBigDecimal("daily_budget"), start, end, days, total, spent,
            rs.getInt("messages_count"), rs.getInt("comments_count"), rs.getTimestamp("created_at").toInstant(),
            orders, rs.getLong("delivered"), money(rs.getBigDecimal("margin")),
            orders == 0 ? null : spent.divide(BigDecimal.valueOf(orders), 2, RoundingMode.HALF_UP));
    }

    private static BigDecimal money(BigDecimal v) {
        return (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_UP);
    }
}
