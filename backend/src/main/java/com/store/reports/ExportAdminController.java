package com.store.reports;

import com.store.finance.FinanceDtos.Movement;
import com.store.finance.FinanceService;
import java.math.BigDecimal;
import java.sql.Types;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.Set;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * Spreadsheets for Excel (CSV): orders, order lines, and the cash-box statement. Admin only: they carry
 * wholesale costs. Dates are Amman days, both included; at most a year at a time.
 */
@RestController
@RequestMapping("/api/admin/export")
public class ExportAdminController {

    private static final ZoneId STORE = ZoneId.of("Asia/Amman");
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(STORE);
    private static final Set<String> STATUSES =
        Set.of("PENDING_PAYMENT", "PREPARING", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED", "REFUSED");
    private static final Map<String, String> STATUS_AR = Map.of(
        "PENDING_PAYMENT", "بانتظار الدفع", "PREPARING", "قيد التجهيز", "SHIPPED", "تم الشحن",
        "DELIVERED", "تم التسليم", "CANCELLED", "ملغى", "RETURNED", "مرتجع", "REFUSED", "رُفض عند الاستلام");
    private static final Map<String, String> PAYMENT_AR = Map.of(
        "UNPAID", "غير مدفوع", "AWAITING_TRANSFER", "بانتظار التحويل", "PAID", "مدفوع");
    private static final Map<String, String> SOURCE_AR = Map.of("WEBSITE", "الموقع", "EMPLOYEE", "موظف", "ADMIN", "المدير");
    private static final Map<String, String> CASH_AR = Map.of(
        "OPENING", "رصيد افتتاحي", "DEPOSIT", "إيداع", "WITHDRAWAL", "سحب", "EXPENSE", "مصروف", "SALARY", "راتب",
        "PURCHASE", "شراء بضاعة", "ORDER", "طلب", "AD", "إعلان");

    private final NamedParameterJdbcTemplate jdbc;
    private final FinanceService finance;

    public ExportAdminController(NamedParameterJdbcTemplate jdbc, FinanceService finance) {
        this.jdbc = jdbc;
        this.finance = finance;
    }

    /** One row per order created in the range. */
    @GetMapping("/orders")
    public ResponseEntity<byte[]> orders(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                         @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                         @RequestParam(required = false) String status) {
        LocalDate[] r = range(from, to);
        Csv csv = new Csv().row("رقم الطلب", "التاريخ", "المصدر", "الحالة", "طريقة الدفع", "حالة الدفع", "الزبونة", "الهاتف",
            "المحافظة", "العنوان", "عدد القطع", "مجموع القطع", "رسوم التوصيل", "المجموع", "تكلفة المندوب",
            "تكلفة القطع (جملة)", "أنشأه", "الحملة", "ملاحظات", "ملاحظات التوصيل");
        jdbc.query("""
            SELECT o.*, u.full_name AS created_by_name, c.name AS campaign_name,
                   (SELECT COALESCE(SUM(i.qty), 0) FROM order_items i WHERE i.order_id = o.id) AS pieces,
                   (SELECT COALESCE(SUM(i.qty * i.unit_wholesale_price), 0) FROM order_items i WHERE i.order_id = o.id) AS items_cost
            FROM orders o
            LEFT JOIN users u ON u.id = o.created_by
            LEFT JOIN ad_campaigns c ON c.id = o.ad_campaign_id
            """ + WHERE + " ORDER BY o.created_at, o.id", params(r, status), rs -> {
                csv.row(rs.getString("order_no"), STAMP.format(rs.getTimestamp("created_at").toInstant()),
                    SOURCE_AR.get(rs.getString("source")), STATUS_AR.get(rs.getString("status")),
                    "CLIQ".equals(rs.getString("payment_method")) ? "كليك" : "عند الاستلام",
                    PAYMENT_AR.get(rs.getString("payment_status")), rs.getString("customer_name"),
                    Csv.phone(rs.getString("phone")), rs.getString("governorate"), rs.getString("address"),
                    rs.getInt("pieces"), rs.getBigDecimal("items_total"), rs.getBigDecimal("delivery_fee"),
                    rs.getBigDecimal("grand_total"), rs.getBigDecimal("delivery_cost"), rs.getBigDecimal("items_cost"),
                    rs.getString("created_by_name"), rs.getString("campaign_name"), rs.getString("notes"),
                    rs.getString("delivery_notes"));
            });
        return file(csv, "orders", r);
    }

    /** One row per piece line, for "what sold" pivots. */
    @GetMapping("/order-items")
    public ResponseEntity<byte[]> orderItems(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                             @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                             @RequestParam(required = false) String status) {
        LocalDate[] r = range(from, to);
        Csv csv = new Csv().row("رقم الطلب", "التاريخ", "الحالة", "الموديل", "اللون", "المقاس", "الكمية",
            "سعر البيع", "سعر الجملة", "مجموع البيع", "الهامش");
        jdbc.query("""
            SELECT o.order_no, o.created_at, o.status, i.product_name, i.color, i.size, i.qty,
                   i.unit_sale_price, i.unit_wholesale_price
            FROM order_items i JOIN orders o ON o.id = i.order_id
            """ + WHERE + " ORDER BY o.created_at, o.id, i.id", params(r, status), rs -> {
                BigDecimal sale = rs.getBigDecimal("unit_sale_price"), cost = rs.getBigDecimal("unit_wholesale_price");
                BigDecimal qty = BigDecimal.valueOf(rs.getInt("qty"));
                csv.row(rs.getString("order_no"), STAMP.format(rs.getTimestamp("created_at").toInstant()),
                    STATUS_AR.get(rs.getString("status")), rs.getString("product_name"), rs.getString("color"),
                    rs.getString("size"), rs.getInt("qty"), sale, cost, sale.multiply(qty), sale.subtract(cost).multiply(qty));
            });
        return file(csv, "order-items", r);
    }

    /** The cash-box statement, the same lines as the finance page. */
    @GetMapping("/cash")
    public ResponseEntity<byte[]> cash(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                       @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        LocalDate[] r = range(from, to);
        Csv csv = new Csv().row("التاريخ", "النوع", "البيان", "التفاصيل", "المبلغ (+ داخل / - خارج)");
        for (Movement m : finance.movements(r[0], r[1])) {
            csv.row(m.date().toString(), CASH_AR.getOrDefault(m.type(), m.type()), m.title(), m.detail(), m.amount());
        }
        return file(csv, "cash", r);
    }

    private static final String WHERE = """
        WHERE o.deleted_at IS NULL
          AND o.created_at >= (CAST(:from AS DATE)::timestamp AT TIME ZONE 'Asia/Amman')
          AND o.created_at < ((CAST(:to AS DATE) + 1)::timestamp AT TIME ZONE 'Asia/Amman')
          AND (CAST(:status AS TEXT) IS NULL OR o.status = CAST(:status AS TEXT))
        """;

    private static MapSqlParameterSource params(LocalDate[] r, String status) {
        String s = status == null || status.isBlank() ? null : status.trim();
        if (s != null && !STATUSES.contains(s)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "حالة غير معروفة");
        return new MapSqlParameterSource().addValue("from", r[0], Types.DATE).addValue("to", r[1], Types.DATE)
            .addValue("status", s, Types.VARCHAR);
    }

    /** Missing to = today; missing from = first day of to's month. */
    private static LocalDate[] range(LocalDate from, LocalDate to) {
        LocalDate t = to == null ? LocalDate.now(STORE) : to;
        LocalDate f = from == null ? t.withDayOfMonth(1) : from;
        if (f.isAfter(t)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "تاريخ البداية بعد تاريخ النهاية");
        if (f.plusYears(1).isBefore(t)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "الفترة سنة على الأكثر");
        return new LocalDate[] { f, t };
    }

    private static ResponseEntity<byte[]> file(Csv csv, String name, LocalDate[] r) {
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"ayla-" + name + "-" + r[0] + "_" + r[1] + ".csv\"")
            .contentType(new MediaType("text", "csv", java.nio.charset.StandardCharsets.UTF_8))
            .body(csv.bytes());
    }
}
