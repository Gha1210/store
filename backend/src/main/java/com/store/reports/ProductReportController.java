package com.store.reports;

import java.math.BigDecimal;
import java.sql.Types;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * Per product (and per colour/size inside it): how much was ordered, delivered and sent back in a period,
 * what it earned, and what is still on the shelf. Counts orders CREATED in the period (Amman days, both
 * included); cancelled orders are left out of "ordered". Admin only: it shows profit.
 */
@RestController
@RequestMapping("/api/admin/reports/products")
public class ProductReportController {

    public record VariantRow(Long id, String color, String size, int stock, int ordered, int delivered, int returned) {}

    public record ProductRow(Long id, String name, String category, boolean deleted, int stock,
                             int ordered, int delivered, int returned, BigDecimal revenue, BigDecimal profit,
                             Instant lastOrderedAt, List<VariantRow> variants) {}

    public record ProductReport(LocalDate from, LocalDate to, List<ProductRow> products) {}

    private static final ZoneId STORE = ZoneId.of("Asia/Amman");

    private final NamedParameterJdbcTemplate jdbc;

    public ProductReportController(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Missing to = today; missing from = 30 days before to. At most one year. */
    @GetMapping
    public ProductReport report(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        LocalDate t = to == null ? LocalDate.now(STORE) : to;
        LocalDate f = from == null ? t.minusDays(29) : from;
        if (f.isAfter(t)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "تاريخ البداية بعد تاريخ النهاية");
        if (f.plusYears(1).isBefore(t)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "الفترة سنة على الأكثر");

        var params = new MapSqlParameterSource().addValue("from", f, Types.DATE).addValue("to", t, Types.DATE);
        Map<Long, ProductRow> products = new LinkedHashMap<>();
        Map<Long, List<VariantRow>> variants = new LinkedHashMap<>();
        jdbc.query("""
            WITH it AS (
                SELECT i.variant_id, i.qty, i.unit_sale_price, i.unit_wholesale_price, o.status
                FROM order_items i JOIN orders o ON o.id = i.order_id
                WHERE o.deleted_at IS NULL
                  AND o.created_at >= (CAST(:from AS DATE)::timestamp AT TIME ZONE 'Asia/Amman')
                  AND o.created_at < ((CAST(:to AS DATE) + 1)::timestamp AT TIME ZONE 'Asia/Amman')
            ), v AS (
                SELECT v.id, v.product_id, v.color, v.size, v.stock_qty,
                       COALESCE(SUM(it.qty) FILTER (WHERE it.status <> 'CANCELLED'), 0) AS ordered,
                       COALESCE(SUM(it.qty) FILTER (WHERE it.status = 'DELIVERED'), 0) AS delivered,
                       COALESCE(SUM(it.qty) FILTER (WHERE it.status IN ('RETURNED', 'REFUSED')), 0) AS returned,
                       COALESCE(SUM(it.qty * it.unit_sale_price) FILTER (WHERE it.status = 'DELIVERED'), 0) AS revenue,
                       COALESCE(SUM(it.qty * (it.unit_sale_price - it.unit_wholesale_price))
                                FILTER (WHERE it.status = 'DELIVERED'), 0) AS profit
                FROM product_variants v LEFT JOIN it ON it.variant_id = v.id
                GROUP BY v.id
            ), last AS (
                SELECT v.product_id, MAX(o.created_at) AS last_at
                FROM order_items i JOIN orders o ON o.id = i.order_id JOIN product_variants v ON v.id = i.variant_id
                WHERE o.deleted_at IS NULL AND o.status <> 'CANCELLED'
                GROUP BY v.product_id
            )
            SELECT p.id AS product_id, p.name, c.name AS category, p.deleted_at IS NOT NULL AS deleted, last.last_at,
                   v.id, v.color, v.size, v.stock_qty, v.ordered, v.delivered, v.returned, v.revenue, v.profit
            FROM products p
            JOIN categories c ON c.id = p.category_id
            JOIN v ON v.product_id = p.id
            LEFT JOIN last ON last.product_id = p.id
            WHERE p.deleted_at IS NULL
               OR EXISTS (SELECT 1 FROM v x WHERE x.product_id = p.id AND (x.ordered > 0 OR x.returned > 0))
            ORDER BY p.id, v.color, v.size
            """, params, rs -> {
                long pid = rs.getLong("product_id");
                int stock = rs.getInt("stock_qty"), ordered = rs.getInt("ordered"),
                    delivered = rs.getInt("delivered"), returned = rs.getInt("returned");
                variants.computeIfAbsent(pid, k -> new ArrayList<>()).add(new VariantRow(rs.getLong("id"),
                    rs.getString("color"), rs.getString("size"), stock, ordered, delivered, returned));
                ProductRow old = products.get(pid);
                var last = rs.getTimestamp("last_at");
                products.put(pid, new ProductRow(pid, rs.getString("name"), rs.getString("category"),
                    rs.getBoolean("deleted"),
                    (old == null ? 0 : old.stock()) + stock,
                    (old == null ? 0 : old.ordered()) + ordered,
                    (old == null ? 0 : old.delivered()) + delivered,
                    (old == null ? 0 : old.returned()) + returned,
                    (old == null ? BigDecimal.ZERO : old.revenue()).add(rs.getBigDecimal("revenue")),
                    (old == null ? BigDecimal.ZERO : old.profit()).add(rs.getBigDecimal("profit")),
                    last == null ? null : last.toInstant(), null));
            });
        List<ProductRow> out = new ArrayList<>();
        products.forEach((id, p) -> out.add(new ProductRow(p.id(), p.name(), p.category(), p.deleted(), p.stock(),
            p.ordered(), p.delivered(), p.returned(), p.revenue(), p.profit(), p.lastOrderedAt(), variants.get(id))));
        return new ProductReport(f, t, out);
    }
}
