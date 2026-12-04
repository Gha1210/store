package com.store.dashboard;

import com.store.dashboard.DashboardDtos.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/**
 * Dashboard figures for a range of Amman calendar days (both ends included).
 *
 * Rules agreed with the owner (2026-12-05):
 * - An order's profit belongs to the day it reached its final state (DELIVERED, RETURNED or REFUSED),
 *   taken from order_status_history. A DELIVERED order that is later RETURNED moves to the return day
 *   and then only counts its delivery fee against the courier cost.
 * - A campaign's cost is spread evenly over its days; a campaign with no end date runs until today.
 */
@Service
public class DashboardService {

    static final ZoneId STORE_ZONE = ZoneId.of("Asia/Amman");
    private static final int MAX_DAYS = 366 * 3;

    /** Orders whose current final status was reached inside [from, to] (Amman days). */
    private static final String SETTLED = """
        WITH settled AS (
            SELECT o.id, o.status, o.delivery_fee, o.delivery_cost
            FROM orders o
            WHERE o.deleted_at IS NULL
              AND o.status IN ('DELIVERED', 'RETURNED', 'REFUSED')
              AND COALESCE((SELECT MAX(h.changed_at) FROM order_status_history h
                            WHERE h.order_id = o.id AND h.to_status = o.status), o.updated_at)
                  >= (CAST(:from AS DATE)::timestamp AT TIME ZONE 'Asia/Amman')
              AND COALESCE((SELECT MAX(h.changed_at) FROM order_status_history h
                            WHERE h.order_id = o.id AND h.to_status = o.status), o.updated_at)
                  < ((CAST(:to AS DATE) + 1)::timestamp AT TIME ZONE 'Asia/Amman')
        )
        """;

    private final NamedParameterJdbcTemplate jdbc;

    public DashboardService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Dashboard load(LocalDate from, LocalDate to) {
        LocalDate today = LocalDate.now(STORE_ZONE);
        if (to == null) to = today;
        if (from == null) from = to;
        if (from.isAfter(to)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "تاريخ البداية بعد تاريخ النهاية");
        }
        if (ChronoUnit.DAYS.between(from, to) > MAX_DAYS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "المدة طويلة جداً، اختر ثلاث سنوات أو أقل");
        }
        var p = new MapSqlParameterSource()
            .addValue("from", from)
            .addValue("to", to)
            .addValue("today", today);

        return new Dashboard(from, to, profit(p), orderCounts(p), pipeline(), topModels(p),
            lowStock(), lowStockTotal());
    }

    // ---------------------------------------------------------------------

    private Profit profit(MapSqlParameterSource p) {
        record Settled(long delivered, long returned, long refused, BigDecimal fees, BigDecimal costs, long missing) {}
        Settled s = jdbc.queryForObject(SETTLED + """
            SELECT COUNT(*) FILTER (WHERE status = 'DELIVERED') AS delivered,
                   COUNT(*) FILTER (WHERE status = 'RETURNED')  AS returned,
                   COUNT(*) FILTER (WHERE status = 'REFUSED')   AS refused,
                   COALESCE(SUM(delivery_fee), 0)               AS fees,
                   COALESCE(SUM(delivery_cost), 0)              AS costs,
                   COUNT(*) FILTER (WHERE delivery_cost IS NULL) AS missing
            FROM settled
            """, p, (rs, i) -> new Settled(rs.getLong("delivered"), rs.getLong("returned"), rs.getLong("refused"),
                rs.getBigDecimal("fees"), rs.getBigDecimal("costs"), rs.getLong("missing")));

        record Items(BigDecimal sales, BigDecimal margin, long pieces) {}
        Items it = jdbc.queryForObject(SETTLED + """
            SELECT COALESCE(SUM(i.unit_sale_price * i.qty), 0)                          AS sales,
                   COALESCE(SUM((i.unit_sale_price - i.unit_wholesale_price) * i.qty), 0) AS margin,
                   COALESCE(SUM(i.qty), 0)                                              AS pieces
            FROM order_items i
            JOIN settled s ON s.id = i.order_id AND s.status = 'DELIVERED'
            """, p, (rs, i) -> new Items(rs.getBigDecimal("sales"), rs.getBigDecimal("margin"), rs.getLong("pieces")));

        // Each campaign's cost × (days it overlaps the range) / (days it runs). Open campaigns run until today.
        record Ads(BigDecimal cost, long campaigns) {}
        Ads ads = jdbc.queryForObject("""
            WITH c AS (
                SELECT cost, start_date, GREATEST(COALESCE(end_date, CAST(:today AS DATE)), start_date) AS end_date
                FROM ad_campaigns
            )
            SELECT COALESCE(SUM(cost
                       * (LEAST(end_date, CAST(:to AS DATE)) - GREATEST(start_date, CAST(:from AS DATE)) + 1)
                       / (end_date - start_date + 1)::numeric), 0) AS cost,
                   COUNT(*) AS campaigns
            FROM c
            WHERE start_date <= CAST(:to AS DATE) AND end_date >= CAST(:from AS DATE)
            """, p, (rs, i) -> new Ads(rs.getBigDecimal("cost"), rs.getLong("campaigns")));

        BigDecimal adCost = money(ads.cost());
        BigDecimal net = it.margin().add(s.fees()).subtract(s.costs()).subtract(adCost);
        return new Profit(money(it.sales()), money(it.margin()), money(s.fees()), money(s.costs()), adCost,
            money(net), it.pieces(), s.delivered(), s.returned(), s.refused(), s.missing(), ads.campaigns());
    }

    private OrderCounts orderCounts(MapSqlParameterSource p) {
        return jdbc.queryForObject("""
            SELECT COUNT(*) AS created,
                   COUNT(*) FILTER (WHERE status = 'CANCELLED') AS cancelled,
                   COUNT(*) FILTER (WHERE status IN ('PENDING_PAYMENT', 'PREPARING', 'SHIPPED')) AS open,
                   COUNT(*) FILTER (WHERE status IN ('DELIVERED', 'RETURNED', 'REFUSED')) AS settled
            FROM orders
            WHERE deleted_at IS NULL
              AND created_at >= (CAST(:from AS DATE)::timestamp AT TIME ZONE 'Asia/Amman')
              AND created_at < ((CAST(:to AS DATE) + 1)::timestamp AT TIME ZONE 'Asia/Amman')
            """, p, (rs, i) -> new OrderCounts(rs.getLong("created"), rs.getLong("cancelled"),
                rs.getLong("open"), rs.getLong("settled")));
    }

    private Pipeline pipeline() {
        return jdbc.queryForObject("""
            SELECT COUNT(*) FILTER (WHERE status = 'PENDING_PAYMENT') AS pending_payment,
                   COUNT(*) FILTER (WHERE status = 'PREPARING')       AS preparing,
                   COUNT(*) FILTER (WHERE status = 'SHIPPED')         AS shipped,
                   (SELECT COUNT(*) FROM approval_requests a JOIN orders d ON d.id = a.order_id
                    WHERE a.type = 'DELETE_ORDER' AND a.status = 'PENDING' AND d.deleted_at IS NULL) AS pending_deletes
            FROM orders
            WHERE deleted_at IS NULL
            """, new MapSqlParameterSource(), (rs, i) -> new Pipeline(rs.getLong("pending_payment"),
                rs.getLong("preparing"), rs.getLong("shipped"), rs.getLong("pending_deletes")));
    }

    private List<TopModel> topModels(MapSqlParameterSource p) {
        return jdbc.query(SETTLED + """
            SELECT pr.id, pr.name, SUM(i.qty) AS qty,
                   SUM((i.unit_sale_price - i.unit_wholesale_price) * i.qty) AS margin
            FROM order_items i
            JOIN settled s ON s.id = i.order_id AND s.status = 'DELIVERED'
            JOIN product_variants v ON v.id = i.variant_id
            JOIN products pr ON pr.id = v.product_id
            GROUP BY pr.id, pr.name
            ORDER BY qty DESC, margin DESC
            LIMIT 8
            """, p, (rs, i) -> new TopModel(rs.getLong("id"), rs.getString("name"), rs.getLong("qty"),
                money(rs.getBigDecimal("margin"))));
    }

    /** Same rule as the inventory page's "low only" filter. */
    private List<LowStockRow> lowStock() {
        return jdbc.query("""
            SELECT v.id, p.id AS product_id, p.name, v.color, v.size, v.stock_qty, v.low_stock_threshold
            FROM product_variants v
            JOIN products p ON p.id = v.product_id AND p.deleted_at IS NULL
            WHERE v.stock_qty <= v.low_stock_threshold
            ORDER BY v.stock_qty, p.name, v.color, v.size
            LIMIT 8
            """, new MapSqlParameterSource(), (rs, i) -> new LowStockRow(rs.getLong("id"), rs.getLong("product_id"),
                rs.getString("name"), rs.getString("color"), rs.getString("size"),
                rs.getInt("stock_qty"), rs.getInt("low_stock_threshold")));
    }

    private long lowStockTotal() {
        Long n = jdbc.queryForObject("""
            SELECT COUNT(*) FROM product_variants v
            JOIN products p ON p.id = v.product_id AND p.deleted_at IS NULL
            WHERE v.stock_qty <= v.low_stock_threshold
            """, new MapSqlParameterSource(), Long.class);
        return n == null ? 0 : n;
    }

    private static BigDecimal money(BigDecimal v) {
        return (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_UP);
    }
}
