package com.store.finance;

import static com.store.finance.MoneySql.*;

import com.store.common.AuditLog;
import com.store.finance.FinanceDtos.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * The cash box (الصندوق) and the accounting screens.
 *
 * Rules agreed with the owner (2026-12-05):
 * - Stock added as RESTOCK (including a variant's first stock) takes wholesale price x qty out of the box.
 * - A delivered order puts its grand total minus the courier cost into the box, on the day it was delivered.
 *   A returned or refused order puts only its delivery fee minus the courier cost.
 * - Ad campaigns come out day by day up to today: the daily budget, or the whole cost spread over its days.
 * - Salaries come out when the admin presses "pay" for an employee and a month.
 * - Opening balance, deposits, withdrawals and expenses are entered by hand.
 */
@Service
public class FinanceService {

    static final ZoneId STORE_ZONE = ZoneId.of("Asia/Amman");
    /** Far enough back to cover everything when working out the balance. */
    private static final LocalDate BEGINNING = LocalDate.of(2000, 1, 1);
    private static final int MAX_DAYS = 366 * 3;

    private static final String ENTRY_SELECT = """
        SELECT e.*, u.full_name AS employee_name, v.product_id, p.name AS product_name, v.color, v.size,
               cb.full_name AS created_by_name
        FROM cash_entries e
        LEFT JOIN users u ON u.id = e.employee_id
        LEFT JOIN product_variants v ON v.id = e.variant_id
        LEFT JOIN products p ON p.id = v.product_id
        LEFT JOIN users cb ON cb.id = e.created_by
        """;

    private static final Map<String, String> KIND_TITLES = Map.of(
        "OPENING", "رصيد افتتاحي", "DEPOSIT", "إيداع", "WITHDRAWAL", "سحب",
        "EXPENSE", "مصروف", "SALARY", "راتب", "PURCHASE", "شراء بضاعة");
    private static final Map<String, String> SETTLED_TITLES = Map.of(
        "DELIVERED", "تم التسليم", "RETURNED", "مرتجع", "REFUSED", "مرفوض عند المعاينة");

    private final NamedParameterJdbcTemplate jdbc;
    private final AuditLog audit;

    public FinanceService(NamedParameterJdbcTemplate jdbc, AuditLog audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    public static LocalDate today() {
        return LocalDate.now(STORE_ZONE);
    }

    // =====================================================================
    // balance and flows
    // =====================================================================

    /** Everything that went in and out of the box up to today. */
    public BigDecimal balance() {
        LocalDate today = today();
        return flow(BEGINNING, today, today).net();
    }

    public Summary summary(LocalDate from, LocalDate to) {
        LocalDate today = today();
        LocalDate[] r = range(from, to, today);
        var p = new MapSqlParameterSource().addValue("from", r[0]).addValue("to", r[1]);
        List<CategoryTotal> byCategory = jdbc.query("""
            SELECT category, SUM(amount) AS amount, COUNT(*) AS n FROM cash_entries
            WHERE deleted_at IS NULL AND kind = 'EXPENSE' AND entry_date BETWEEN :from AND :to
            GROUP BY category ORDER BY SUM(amount) DESC
            """, p, (rs, i) -> new CategoryTotal(rs.getString("category"), money(rs.getBigDecimal("amount")), rs.getLong("n")));
        return new Summary(r[0], r[1], balance(), flow(r[0], r[1], today), byCategory);
    }

    /** Money in and out over [from, to] (Amman days, both included). Ads only count days up to today. */
    public Flow flow(LocalDate from, LocalDate to, LocalDate today) {
        var p = new MapSqlParameterSource().addValue("from", from).addValue("to", to).addValue("today", today);

        Map<String, BigDecimal> byKind = new HashMap<>();
        jdbc.query("""
            SELECT kind, SUM(amount) AS amount FROM cash_entries
            WHERE deleted_at IS NULL AND entry_date BETWEEN :from AND :to
            GROUP BY kind
            """, p, rs -> { byKind.put(rs.getString("kind"), rs.getBigDecimal("amount")); });

        record Orders(BigDecimal cash, long n, long missing) {}
        Orders o = jdbc.queryForObject("SELECT COALESCE(SUM(" + ORDER_CASH + "), 0) AS cash, COUNT(*) AS n, "
            + "COUNT(*) FILTER (WHERE o.delivery_cost IS NULL) AS missing "
            + "FROM orders o WHERE o.deleted_at IS NULL AND o.status IN ('DELIVERED', 'RETURNED', 'REFUSED') "
            + "AND " + SETTLED_AT + " >= " + dayStart("from") + " AND " + SETTLED_AT + " < " + dayEnd("to"),
            p, (rs, i) -> new Orders(rs.getBigDecimal("cash"), rs.getLong("n"), rs.getLong("missing")));

        BigDecimal ads = adSpend(p);

        BigDecimal opening = money(byKind.get("OPENING")), deposits = money(byKind.get("DEPOSIT"));
        BigDecimal withdrawals = money(byKind.get("WITHDRAWAL")), purchases = money(byKind.get("PURCHASE"));
        BigDecimal salaries = money(byKind.get("SALARY")), expenses = money(byKind.get("EXPENSE"));
        BigDecimal ordersIn = money(o.cash());
        BigDecimal in = opening.add(deposits).add(ordersIn);
        BigDecimal out = withdrawals.add(purchases).add(ads).add(salaries).add(expenses);
        return new Flow(opening, deposits, ordersIn, withdrawals, purchases, ads, salaries, expenses,
            in, out, in.subtract(out), o.n(), o.missing());
    }

    /** Campaign spend over [:from, :to], never past :today. */
    BigDecimal adSpend(MapSqlParameterSource p) {
        BigDecimal v = jdbc.queryForObject("WITH " + CAMPAIGN_DAYS + " SELECT COALESCE(SUM(d.rate * "
            + overlapDays("CAST(:from AS DATE)", "LEAST(CAST(:to AS DATE), CAST(:today AS DATE))")
            + "), 0) FROM campaign_days d", p, BigDecimal.class);
        return money(v);
    }

    /** Salaries and other expenses paid inside [from, to]; the dashboard takes them off the profit. */
    public BigDecimal[] salariesAndExpenses(LocalDate from, LocalDate to) {
        var p = new MapSqlParameterSource().addValue("from", from).addValue("to", to);
        return jdbc.queryForObject("""
            SELECT COALESCE(SUM(amount) FILTER (WHERE kind = 'SALARY'), 0)  AS salaries,
                   COALESCE(SUM(amount) FILTER (WHERE kind = 'EXPENSE'), 0) AS expenses
            FROM cash_entries WHERE deleted_at IS NULL AND entry_date BETWEEN :from AND :to
            """, p, (rs, i) -> new BigDecimal[] { money(rs.getBigDecimal("salaries")), money(rs.getBigDecimal("expenses")) });
    }

    // =====================================================================
    // statement: every line that moved the box in a range
    // =====================================================================

    public List<Movement> movements(LocalDate from, LocalDate to) {
        LocalDate today = today();
        LocalDate[] r = range(from, to, today);
        var p = new MapSqlParameterSource().addValue("from", r[0]).addValue("to", r[1]).addValue("today", today);
        List<Movement> out = new ArrayList<>();

        for (Entry e : entries(null, null, r[0], r[1])) {
            boolean in = e.kind().equals("OPENING") || e.kind().equals("DEPOSIT");
            out.add(new Movement(e.kind(), e.date(), in ? e.amount() : e.amount().negate(), title(e), detail(e),
                e.id(), null, null, e.productId(), e.employeeId()));
        }

        out.addAll(jdbc.query("SELECT o.id, o.order_no, o.status, o.customer_name, o.delivery_cost, "
            + ORDER_CASH + " AS cash, CAST((" + SETTLED_AT + ") AT TIME ZONE 'Asia/Amman' AS DATE) AS day "
            + "FROM orders o WHERE o.deleted_at IS NULL AND o.status IN ('DELIVERED', 'RETURNED', 'REFUSED') "
            + "AND " + SETTLED_AT + " >= " + dayStart("from") + " AND " + SETTLED_AT + " < " + dayEnd("to"),
            p, (rs, i) -> new Movement("ORDER", rs.getObject("day", LocalDate.class), money(rs.getBigDecimal("cash")),
                "طلب " + rs.getString("order_no"),
                SETTLED_TITLES.get(rs.getString("status")) + " · " + rs.getString("customer_name")
                    + (rs.getBigDecimal("delivery_cost") == null ? " · بلا تكلفة مندوب" : ""),
                null, rs.getLong("id"), null, null, null)));

        String days = overlapDays("CAST(:from AS DATE)", "LEAST(CAST(:to AS DATE), CAST(:today AS DATE))");
        out.addAll(jdbc.query("WITH " + CAMPAIGN_DAYS + " SELECT d.id, d.name, d.platform, d.rate * " + days + " AS spend, "
            + days + " AS days, LEAST(d.last_day, CAST(:to AS DATE), CAST(:today AS DATE)) AS day "
            + "FROM campaign_days d WHERE " + days + " > 0",
            p, (rs, i) -> new Movement("AD", rs.getObject("day", LocalDate.class), money(rs.getBigDecimal("spend")).negate(),
                "إعلان: " + rs.getString("name"),
                (rs.getString("platform").equals("FACEBOOK") ? "فيسبوك" : "إنستغرام") + " · " + rs.getInt("days")
                    + (rs.getInt("days") == 1 ? " يوم" : " أيام") + " في هذه المدة",
                null, null, rs.getLong("id"), null, null)));

        out.removeIf(m -> m.amount().signum() == 0);
        out.sort(Comparator.comparing(Movement::date).reversed());
        return out;
    }

    private static String title(Entry e) {
        return switch (e.kind()) {
            case "EXPENSE" -> "مصروف: " + e.category();
            case "SALARY" -> "راتب " + e.employeeName();
            case "PURCHASE" -> "شراء بضاعة: " + e.productName();
            default -> KIND_TITLES.get(e.kind());
        };
    }

    private static String detail(Entry e) {
        String d = switch (e.kind()) {
            case "SALARY" -> "عن شهر " + YearMonth.from(e.salaryMonth());
            case "PURCHASE" -> e.color() + " · " + e.size() + " · " + e.qty() + " × " + e.unitCost().toPlainString();
            default -> null;
        };
        if (e.note() == null) return d;
        return d == null ? e.note() : d + " · " + e.note();
    }

    // =====================================================================
    // stored entries
    // =====================================================================

    public List<Entry> entries(String kind, Long employeeId, LocalDate from, LocalDate to) {
        var p = new MapSqlParameterSource()
            .addValue("kind", kind, Types.VARCHAR)
            .addValue("emp", employeeId, Types.BIGINT)
            .addValue("from", from, Types.DATE)
            .addValue("to", to, Types.DATE);
        return jdbc.query(ENTRY_SELECT + """
            WHERE e.deleted_at IS NULL
              AND (CAST(:kind AS TEXT) IS NULL OR e.kind = CAST(:kind AS TEXT))
              AND (CAST(:emp AS BIGINT) IS NULL OR e.employee_id = CAST(:emp AS BIGINT))
              AND (CAST(:from AS DATE) IS NULL OR e.entry_date >= CAST(:from AS DATE))
              AND (CAST(:to AS DATE) IS NULL OR e.entry_date <= CAST(:to AS DATE))
            ORDER BY e.entry_date DESC, e.id DESC
            LIMIT 1000
            """, p, FinanceService::entryRow);
    }

    public Entry entry(Long id) {
        return jdbc.query(ENTRY_SELECT + " WHERE e.id = :id AND e.deleted_at IS NULL",
                new MapSqlParameterSource("id", id), FinanceService::entryRow)
            .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "الحركة غير موجودة"));
    }

    @Transactional
    public Entry create(EntryRequest r, Long adminId) {
        checkDate(r.date());
        String category = category(r.kind(), r.category());
        Long id;
        try {
            id = jdbc.queryForObject("""
                INSERT INTO cash_entries (kind, amount, entry_date, category, note, created_by)
                VALUES (:kind, :amount, :date, :category, :note, :by) RETURNING id
                """, new MapSqlParameterSource().addValue("kind", r.kind()).addValue("amount", r.amount())
                .addValue("date", r.date()).addValue("category", category).addValue("note", blankToNull(r.note()))
                .addValue("by", adminId), Long.class);
        } catch (DuplicateKeyException e) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "الرصيد الافتتاحي مسجّل من قبل، عدّله بدل إضافة رصيد جديد");
        }
        audit.record(adminId, "CASH_ENTRY_CREATED", "cash_entry", id, Map.of("kind", r.kind(), "amount", r.amount()));
        return entry(id);
    }

    @Transactional
    public Entry update(Long id, EntryUpdate r, Long adminId) {
        Entry old = entry(id);
        if (old.kind().equals("PURCHASE")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "حركة شراء البضاعة تُسجَّل تلقائياً من المخزون، يمكن حذفها فقط");
        }
        checkDate(r.date());
        jdbc.update("UPDATE cash_entries SET amount = :amount, entry_date = :date, category = :category, note = :note WHERE id = :id",
            new MapSqlParameterSource().addValue("amount", r.amount()).addValue("date", r.date())
                .addValue("category", category(old.kind(), r.category())).addValue("note", blankToNull(r.note()))
                .addValue("id", id));
        audit.record(adminId, "CASH_ENTRY_UPDATED", "cash_entry", id,
            Map.of("kind", old.kind(), "from", old.amount(), "to", r.amount()));
        return entry(id);
    }

    /** Soft delete. Deleting a purchase gives the money back to the box but leaves the stock as it is. */
    @Transactional
    public void delete(Long id, Long adminId) {
        Entry e = entry(id);
        jdbc.update("UPDATE cash_entries SET deleted_at = now() WHERE id = :id", new MapSqlParameterSource("id", id));
        audit.record(adminId, "CASH_ENTRY_DELETED", "cash_entry", id, Map.of("kind", e.kind(), "amount", e.amount()));
    }

    /**
     * Called inside the stock transaction when stock is added as RESTOCK.
     * Takes the product's current wholesale price; a product with a zero price costs nothing.
     */
    public void recordPurchase(Long variantId, Long movementId, int qty, Long adminId) {
        if (qty <= 0) return;
        BigDecimal unit = jdbc.queryForObject("""
            SELECT p.wholesale_price FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = :v
            """, new MapSqlParameterSource("v", variantId), BigDecimal.class);
        if (unit == null || unit.signum() == 0) return;
        BigDecimal amount = unit.multiply(BigDecimal.valueOf(qty));
        jdbc.update("""
            INSERT INTO cash_entries (kind, amount, entry_date, variant_id, stock_movement_id, qty, unit_cost, created_by)
            VALUES ('PURCHASE', :amount, :date, :v, :m, :qty, :unit, :by)
            """, new MapSqlParameterSource().addValue("amount", amount).addValue("date", today())
            .addValue("v", variantId).addValue("m", movementId).addValue("qty", qty).addValue("unit", unit)
            .addValue("by", adminId));
    }

    // =====================================================================
    // salaries
    // =====================================================================

    public Payroll payroll(String month) {
        LocalDate m = month(month);
        Map<Long, Entry> paid = new HashMap<>();
        jdbc.query(ENTRY_SELECT + " WHERE e.deleted_at IS NULL AND e.kind = 'SALARY' AND e.salary_month = :m",
            new MapSqlParameterSource("m", m), (rs, i) -> entryRow(rs, i)).forEach(e -> paid.put(e.employeeId(), e));

        List<SalaryRow> rows = jdbc.query("""
            SELECT u.id, u.full_name, u.status, (u.deleted_at IS NOT NULL) AS deleted, p.salary
            FROM users u LEFT JOIN employee_profiles p ON p.user_id = u.id
            WHERE u.role = 'EMPLOYEE'
              AND (u.deleted_at IS NULL OR u.id IN (:paid))
            ORDER BY (u.deleted_at IS NOT NULL), (u.status = 'ACTIVE') DESC, u.full_name
            """, new MapSqlParameterSource("paid", paid.isEmpty() ? List.of(-1L) : paid.keySet()),
            (rs, i) -> new SalaryRow(rs.getLong("id"), rs.getString("full_name"), rs.getString("status"),
                rs.getBoolean("deleted"), rs.getBigDecimal("salary"), paid.get(rs.getLong("id"))));

        BigDecimal due = BigDecimal.ZERO, total = BigDecimal.ZERO;
        for (SalaryRow r : rows) {
            if (r.paid() != null) total = total.add(r.paid().amount());
            else if (!r.deleted() && r.salary() != null) due = due.add(r.salary());
        }
        return new Payroll(YearMonth.from(m).toString(), rows, money(due), money(total));
    }

    @Transactional
    public Entry paySalary(SalaryRequest r, Long adminId) {
        LocalDate m = month(r.month());
        if (m.isAfter(today().withDayOfMonth(1).plusMonths(1))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "لا يمكن صرف راتب لأكثر من شهر قادم");
        }
        LocalDate date = r.date() == null ? today() : r.date();
        checkDate(date);
        String name = jdbc.query("SELECT full_name FROM users WHERE id = :id AND role = 'EMPLOYEE' AND deleted_at IS NULL",
                new MapSqlParameterSource("id", r.employeeId()), (rs, i) -> rs.getString(1))
            .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "الموظف غير موجود"));
        Long id;
        try {
            id = jdbc.queryForObject("""
                INSERT INTO cash_entries (kind, amount, entry_date, note, employee_id, salary_month, created_by)
                VALUES ('SALARY', :amount, :date, :note, :emp, :m, :by) RETURNING id
                """, new MapSqlParameterSource().addValue("amount", r.amount()).addValue("date", date)
                .addValue("note", blankToNull(r.note())).addValue("emp", r.employeeId()).addValue("m", m)
                .addValue("by", adminId), Long.class);
        } catch (DuplicateKeyException e) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "راتب " + name + " عن هذا الشهر مصروف من قبل");
        }
        audit.record(adminId, "SALARY_PAID", "cash_entry", id,
            Map.of("employeeId", r.employeeId(), "month", r.month(), "amount", r.amount()));
        return entry(id);
    }

    // =====================================================================

    private static LocalDate[] range(LocalDate from, LocalDate to, LocalDate today) {
        if (to == null) to = today;
        if (from == null) from = to.withDayOfMonth(1);
        if (from.isAfter(to)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "تاريخ البداية بعد تاريخ النهاية");
        if (ChronoUnit.DAYS.between(from, to) > MAX_DAYS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "المدة طويلة جداً، اختر ثلاث سنوات أو أقل");
        }
        return new LocalDate[] { from, to };
    }

    private static void checkDate(LocalDate d) {
        if (d.isAfter(today())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "التاريخ لا يمكن أن يكون في المستقبل");
        if (d.isBefore(BEGINNING)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "التاريخ غير صحيح");
    }

    private static LocalDate month(String text) {
        try {
            return YearMonth.parse(text).atDay(1);
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "الشهر غير صحيح");
        }
    }

    /** Expenses need a category; other kinds never keep one. */
    private static String category(String kind, String category) {
        if (!kind.equals("EXPENSE")) return null;
        String c = blankToNull(category);
        if (c == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "اختر نوع المصروف");
        return c;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    static BigDecimal money(BigDecimal v) {
        return (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_UP);
    }

    private static Entry entryRow(ResultSet rs, int i) throws SQLException {
        Long emp = (Long) rs.getObject("employee_id", Long.class);
        Long variant = (Long) rs.getObject("variant_id", Long.class);
        return new Entry(rs.getLong("id"), rs.getString("kind"), money(rs.getBigDecimal("amount")),
            rs.getObject("entry_date", LocalDate.class), rs.getString("category"), rs.getString("note"),
            emp, rs.getString("employee_name"), rs.getObject("salary_month", LocalDate.class),
            variant, (Long) rs.getObject("product_id", Long.class), rs.getString("product_name"),
            rs.getString("color"), rs.getString("size"), (Integer) rs.getObject("qty", Integer.class),
            rs.getBigDecimal("unit_cost"), rs.getString("created_by_name"), rs.getTimestamp("created_at").toInstant());
    }
}
