package com.store.order;

import com.store.catalog.MovementRepository;
import com.store.catalog.ProductVariant;
import com.store.catalog.StockMovement;
import com.store.catalog.StockReason;
import com.store.catalog.VariantRepository;
import com.store.common.AuditLog;
import com.store.order.OrderDtos.*;
import com.store.security.AuthUser;
import com.store.user.Phones;
import com.store.user.Role;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Orders: creation deducts stock, edits move the difference, cancel/return/refuse/delete put pieces back.
 * Every stock change is one stock_movements row, every status change one order_status_history row,
 * all inside the same transaction as the order change itself.
 */
@Service
public class OrderService {

    static final ZoneId STORE_ZONE = ZoneId.of("Asia/Amman");
    private static final DateTimeFormatter NO_DATE = DateTimeFormatter.ofPattern("yyMMdd");

    private final NamedParameterJdbcTemplate jdbc;
    private final VariantRepository variants;
    private final MovementRepository movements;
    private final AuditLog audit;

    public OrderService(NamedParameterJdbcTemplate jdbc, VariantRepository variants,
                        MovementRepository movements, AuditLog audit) {
        this.jdbc = jdbc;
        this.variants = variants;
        this.movements = movements;
        this.audit = audit;
    }

    // =====================================================================
    // reads
    // =====================================================================

    /**
     * A website order nobody on the team has touched yet: still waiting (payment or preparing), with no status
     * change, edit or payment change by a team member. The "new" badge on the orders link counts these.
     */
    static final String UNTOUCHED_WEBSITE = """
        o.source = 'WEBSITE' AND o.status IN ('PENDING_PAYMENT', 'PREPARING') AND o.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM order_status_history h JOIN users t ON t.id = h.changed_by
                        WHERE h.order_id = o.id AND t.role IN ('ADMIN', 'EMPLOYEE'))
        AND NOT EXISTS (SELECT 1 FROM audit_logs a JOIN users t ON t.id = a.actor_id
                        WHERE a.entity = 'order' AND a.entity_id = o.id AND t.role IN ('ADMIN', 'EMPLOYEE'))
        """;

    public record NewWebsiteOrders(long count, Instant newestAt) {}

    /** What the team knows about a phone before entering an order for it. No money beyond what staff already see. */
    public record PhoneCheck(String phone, long orders, long open, long delivered, long returned, long cancelled,
                             boolean blocked, String blockReason, boolean hasAccount,
                             String lastName, String lastGovernorate, String lastAddress, String lastOrderNo, Instant lastAt) {}

    private record LastOrder(String name, String governorate, String address, String orderNo, Instant at) {}

    public PhoneCheck phoneCheck(String raw) {
        String phone = Phones.normalize(raw);
        if (!phone.matches("07\\d{8}")) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "رقم الهاتف يجب أن يكون بصيغة 07XXXXXXXX");
        var p = new MapSqlParameterSource("p", phone);
        return jdbc.query("""
            SELECT COUNT(o.id) AS orders,
                   COUNT(o.id) FILTER (WHERE o.status IN ('PENDING_PAYMENT', 'PREPARING', 'SHIPPED')) AS open,
                   COUNT(o.id) FILTER (WHERE o.status = 'DELIVERED') AS delivered,
                   COUNT(o.id) FILTER (WHERE o.status IN ('RETURNED', 'REFUSED')) AS returned,
                   COUNT(o.id) FILTER (WHERE o.status = 'CANCELLED') AS cancelled,
                   (SELECT b.reason FROM blocked_phones b WHERE b.phone = :p) AS block_reason,
                   EXISTS (SELECT 1 FROM blocked_phones b WHERE b.phone = :p) AS blocked,
                   EXISTS (SELECT 1 FROM users u WHERE u.phone = :p AND u.role = 'CUSTOMER' AND u.deleted_at IS NULL) AS has_account
            FROM orders o WHERE o.phone = :p AND o.deleted_at IS NULL
            """, p, rs -> {
                rs.next();
                List<LastOrder> last = jdbc.query("""
                    SELECT customer_name, governorate, address, order_no, created_at FROM orders
                    WHERE phone = :p AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1
                    """, p, (r, n) -> new LastOrder(r.getString(1), r.getString(2), r.getString(3), r.getString(4),
                        r.getTimestamp(5).toInstant()));
                LastOrder l = last.isEmpty() ? new LastOrder(null, null, null, null, null) : last.get(0);
                return new PhoneCheck(phone, rs.getLong("orders"), rs.getLong("open"), rs.getLong("delivered"),
                    rs.getLong("returned"), rs.getLong("cancelled"), rs.getBoolean("blocked"), rs.getString("block_reason"),
                    rs.getBoolean("has_account"), l.name(), l.governorate(), l.address(), l.orderNo(), l.at());
            });
    }

    public NewWebsiteOrders newWebsiteOrders() {
        return jdbc.query("SELECT COUNT(*) AS n, MAX(o.created_at) AS newest FROM orders o WHERE " + UNTOUCHED_WEBSITE,
            new MapSqlParameterSource(), rs -> {
                rs.next();
                var t = rs.getTimestamp("newest");
                return new NewWebsiteOrders(rs.getLong("n"), t == null ? null : t.toInstant());
            });
    }

    public OrderPage list(String q, String status, String paymentStatus, String source, Long createdBy,
                          LocalDate from, LocalDate to, boolean deletePending, boolean newWebsite, int page, int size) {
        int safeSize = Math.min(Math.max(size, 1), 100);
        int safePage = Math.max(page, 0);
        String where = """
            WHERE o.deleted_at IS NULL
              AND (CAST(:status AS TEXT) IS NULL OR o.status = CAST(:status AS TEXT))
              AND (CAST(:payment AS TEXT) IS NULL OR o.payment_status = CAST(:payment AS TEXT))
              AND (CAST(:source AS TEXT) IS NULL OR o.source = CAST(:source AS TEXT))
              AND (CAST(:createdBy AS BIGINT) IS NULL OR o.created_by = CAST(:createdBy AS BIGINT))
              AND (CAST(:from AS DATE) IS NULL OR o.created_at >= (CAST(:from AS DATE)::timestamp AT TIME ZONE 'Asia/Amman'))
              AND (CAST(:to AS DATE) IS NULL OR o.created_at < ((CAST(:to AS DATE) + 1)::timestamp AT TIME ZONE 'Asia/Amman'))
              AND (CAST(:q AS TEXT) IS NULL
                   OR o.order_no ILIKE CAST(:q AS TEXT) OR o.customer_name ILIKE CAST(:q AS TEXT)
                   OR o.phone LIKE CAST(:qPhone AS TEXT))
              AND (:deletePending = FALSE OR EXISTS (SELECT 1 FROM approval_requests a
                   WHERE a.order_id = o.id AND a.type = 'DELETE_ORDER' AND a.status = 'PENDING'))
            """ + (newWebsite ? " AND " + UNTOUCHED_WEBSITE : "");
        String qTrim = q == null ? "" : q.trim();
        var params = new MapSqlParameterSource()
            .addValue("status", blankToNull(status), Types.VARCHAR)
            .addValue("payment", blankToNull(paymentStatus), Types.VARCHAR)
            .addValue("source", blankToNull(source), Types.VARCHAR)
            .addValue("createdBy", createdBy, Types.BIGINT)
            .addValue("from", from, Types.DATE)
            .addValue("to", to, Types.DATE)
            .addValue("q", com.store.common.Like.contains(qTrim), Types.VARCHAR)
            .addValue("qPhone", com.store.common.Like.contains(Phones.normalize(qTrim)), Types.VARCHAR)
            .addValue("deletePending", deletePending, Types.BOOLEAN)
            .addValue("limit", safeSize)
            .addValue("offset", safePage * safeSize);

        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM orders o " + where, params, Long.class);
        List<OrderSummary> rows = jdbc.query("""
            SELECT o.id, o.order_no, o.source, o.status, o.payment_method, o.payment_status, o.customer_name,
                   o.phone, o.governorate, o.grand_total, o.created_at, u.full_name AS created_by_name,
                   (SELECT COALESCE(SUM(i.qty), 0) FROM order_items i WHERE i.order_id = o.id) AS item_count,
                   EXISTS (SELECT 1 FROM approval_requests a WHERE a.order_id = o.id
                           AND a.type = 'DELETE_ORDER' AND a.status = 'PENDING') AS delete_pending
            FROM orders o
            LEFT JOIN users u ON u.id = o.created_by
            """ + where + " ORDER BY o.created_at DESC, o.id DESC LIMIT :limit OFFSET :offset",
            params, (rs, i) -> new OrderSummary(
                rs.getLong("id"), rs.getString("order_no"), rs.getString("source"), rs.getString("status"),
                rs.getString("payment_method"), rs.getString("payment_status"), rs.getString("customer_name"),
                rs.getString("phone"), rs.getString("governorate"), rs.getLong("item_count"),
                rs.getBigDecimal("grand_total"), rs.getString("created_by_name"),
                rs.getTimestamp("created_at").toInstant(), rs.getBoolean("delete_pending")));
        return new OrderPage(rows, total == null ? 0 : total, safePage, safeSize);
    }

    public OrderDetail get(Long id) {
        OrderRow o = findOrder(id, false);
        var p = new MapSqlParameterSource("id", id);
        List<OrderItemDto> items = jdbc.query("""
            SELECT i.*, v.product_id,
                   (SELECT im.url FROM product_images im WHERE im.product_id = v.product_id
                     ORDER BY (im.color = i.color) DESC NULLS LAST, (im.kind = 'FRONT') DESC, im.sort_order, im.id
                     LIMIT 1) AS image_url
            FROM order_items i JOIN product_variants v ON v.id = i.variant_id
            WHERE i.order_id = :id ORDER BY i.id
            """, p, (rs, n) -> new OrderItemDto(
                rs.getLong("id"), rs.getLong("variant_id"), rs.getLong("product_id"), rs.getString("product_name"),
                rs.getString("color"), rs.getString("size"), rs.getInt("qty"), rs.getBigDecimal("unit_sale_price"),
                rs.getBigDecimal("unit_wholesale_price"),
                rs.getBigDecimal("unit_sale_price").multiply(BigDecimal.valueOf(rs.getInt("qty"))),
                rs.getString("image_url")));
        List<HistoryDto> history = jdbc.query("""
            SELECT h.from_status, h.to_status, h.note, h.changed_at, u.full_name
            FROM order_status_history h LEFT JOIN users u ON u.id = h.changed_by
            WHERE h.order_id = :id ORDER BY h.changed_at, h.id
            """, p, (rs, n) -> new HistoryDto(rs.getString("from_status"), rs.getString("to_status"),
                rs.getString("full_name"), rs.getString("note"), rs.getTimestamp("changed_at").toInstant()));
        ApprovalDto pending = approvals("PENDING", id).stream().findFirst().orElse(null);
        String createdByName = o.createdBy == null ? null : jdbc.query(
            "SELECT full_name FROM users WHERE id = :u", new MapSqlParameterSource("u", o.createdBy),
            rs -> rs.next() ? rs.getString(1) : null);
        String campaignName = o.adCampaignId == null ? null : jdbc.query(
            "SELECT name FROM ad_campaigns WHERE id = :c", new MapSqlParameterSource("c", o.adCampaignId),
            rs -> rs.next() ? rs.getString(1) : null);
        BigDecimal itemsCost = items.stream()
            .map(i -> i.unitWholesalePrice().multiply(BigDecimal.valueOf(i.qty())))
            .reduce(BigDecimal.ZERO, BigDecimal::add);

        return new OrderDetail(o.id, o.orderNo, o.source, o.status.name(),
            o.status.next().stream().map(Enum::name).sorted(Comparator.comparingInt(s -> OrderStatus.valueOf(s).ordinal())).toList(),
            o.status.editable(), o.customerId, o.customerName, o.phone, o.governorate, o.address, o.deliveryDate,
            o.paymentMethod.name(), o.paymentStatus.name(), o.paymentProofUrl, o.itemsTotal, o.deliveryFee,
            o.grandTotal, o.deliveryCost, itemsCost, o.adCampaignId, campaignName, o.notes, o.deliveryNotes,
            o.createdBy, createdByName, o.createdAt, o.updatedAt, items, history, pending);
    }

    /** Delete requests; orderId narrows to one order. Admin-only data (who asked, why). */
    public List<ApprovalDto> approvals(String status, Long orderId) {
        return approvals(status, orderId, null);
    }

    /** Delete requests one employee filed, newest first (their own "my requests" list). */
    public List<ApprovalDto> requestsBy(Long userId) {
        return approvals(null, null, userId).stream().limit(20).toList();
    }

    private List<ApprovalDto> approvals(String status, Long orderId, Long requestedBy) {
        var params = new MapSqlParameterSource()
            .addValue("status", blankToNull(status), Types.VARCHAR)
            .addValue("orderId", orderId, Types.BIGINT)
            .addValue("requestedBy", requestedBy, Types.BIGINT);
        return jdbc.query("""
            SELECT a.*, o.order_no, r.full_name AS requested_by_name, d.full_name AS decided_by_name
            FROM approval_requests a
            LEFT JOIN orders o ON o.id = a.order_id
            LEFT JOIN users r ON r.id = a.requested_by
            LEFT JOIN users d ON d.id = a.decided_by
            WHERE (CAST(:status AS TEXT) IS NULL OR a.status = CAST(:status AS TEXT))
              AND (CAST(:orderId AS BIGINT) IS NULL OR a.order_id = CAST(:orderId AS BIGINT))
              AND (CAST(:requestedBy AS BIGINT) IS NULL OR a.requested_by = CAST(:requestedBy AS BIGINT))
            ORDER BY a.created_at DESC, a.id DESC
            LIMIT 200
            """, params, (rs, n) -> new ApprovalDto(
                rs.getLong("id"), rs.getString("type"), (Long) rs.getObject("order_id"), rs.getString("order_no"),
                rs.getString("requested_by_name"), rs.getString("reason"), rs.getString("status"),
                rs.getString("decided_by_name"), rs.getString("decision_note"),
                rs.getTimestamp("created_at").toInstant(),
                rs.getTimestamp("decided_at") == null ? null : rs.getTimestamp("decided_at").toInstant()));
    }

    /** Pieces that can be put on an order: products not deleted, any stock level (the picker shows "sold out"). */
    public List<VariantOption> variantOptions(String q) {
        String qTrim = q == null ? "" : q.trim();
        var params = new MapSqlParameterSource()
            .addValue("q", com.store.common.Like.contains(qTrim), Types.VARCHAR);
        return jdbc.query("""
            SELECT v.id, v.product_id, p.name, v.color, v.size, v.stock_qty, p.sale_price, p.status,
                   (SELECT im.url FROM product_images im WHERE im.product_id = p.id
                     ORDER BY (im.color = v.color) DESC NULLS LAST, (im.kind = 'FRONT') DESC, im.sort_order, im.id
                     LIMIT 1) AS image_url
            FROM product_variants v
            JOIN products p ON p.id = v.product_id AND p.deleted_at IS NULL
            WHERE CAST(:q AS TEXT) IS NULL OR p.name ILIKE CAST(:q AS TEXT)
               OR v.color ILIKE CAST(:q AS TEXT) OR v.sku ILIKE CAST(:q AS TEXT)
            ORDER BY (v.stock_qty > 0) DESC, p.name, v.color, v.size
            LIMIT 60
            """, params, (rs, n) -> new VariantOption(
                rs.getLong("id"), rs.getLong("product_id"), rs.getString("name"), rs.getString("color"),
                rs.getString("size"), rs.getInt("stock_qty"), rs.getBigDecimal("sale_price"),
                rs.getString("image_url"), rs.getString("status")));
    }

    public OrderMeta meta() {
        Map<String, String> settings = new HashMap<>();
        jdbc.query("SELECT key, value FROM app_settings WHERE key IN ('delivery_fee', 'cliq_alias', 'store_whatsapp')",
            rs -> { settings.put(rs.getString(1), rs.getString(2)); });
        List<Option> campaigns = jdbc.query(
            "SELECT id, name, platform FROM ad_campaigns ORDER BY start_date DESC, id DESC LIMIT 100",
            (rs, n) -> new Option(rs.getLong("id"),
                rs.getString("name") + (rs.getString("platform").equals("FACEBOOK") ? " · فيسبوك" : " · إنستغرام")));
        List<Option> staff = jdbc.query("""
            SELECT id, full_name FROM users
            WHERE role IN ('ADMIN', 'EMPLOYEE') AND deleted_at IS NULL ORDER BY role, full_name
            """, (rs, n) -> new Option(rs.getLong("id"), rs.getString("full_name")));
        return new OrderMeta(deliveryFee(settings.get("delivery_fee")), blankToNull(settings.get("cliq_alias")),
            blankToNull(settings.get("store_whatsapp")), campaigns, staff);
    }

    // =====================================================================
    // writes
    // =====================================================================

    @Transactional
    public OrderDetail create(OrderRequest r, AuthUser actor) {
        String phone = checkPhone(r.phone());
        checkCampaign(r.adCampaignId());
        BigDecimal fee = r.deliveryFee() != null ? r.deliveryFee().setScale(2, RoundingMode.HALF_UP)
            : deliveryFee(setting("delivery_fee"));
        Long orderId = insert(new Draft(actor.role() == Role.ADMIN ? "ADMIN" : "EMPLOYEE", actor.id(),
            customerIdFor(phone), r.adCampaignId(), r.customerName(), phone, r.governorate(), r.address(),
            r.deliveryDate(), r.paymentMethod(), fee, r.notes(), r.items(), false, null), "إنشاء الطلب");
        return get(orderId);
    }

    /**
     * Checkout on the website. The caller (ShopService) has already checked the phone is allowed and under the
     * open-order limit, inside the same transaction. Only ACTIVE products in active categories can be bought,
     * the fee always comes from settings, and when expectedItemsTotal is given the order is refused if the
     * prices changed since the customer looked at the cart.
     *
     * @param customerId the signed-in customer, or null for a guest
     * @return the new order's id
     */
    @Transactional
    public Long createFromWebsite(String customerName, String phone, String governorate, String address,
                                  PaymentMethod method, String notes, List<OrderItemRequest> items,
                                  Long customerId, BigDecimal expectedItemsTotal) {
        return insert(new Draft("WEBSITE", null, customerId, null, customerName, checkPhone(phone), governorate,
            address, null, method, deliveryFee(setting("delivery_fee")), notes, items, true, expectedItemsTotal),
            "طلب من الموقع");
    }

    /** Everything a new order needs; phone is already normalised. */
    private record Draft(String source, Long createdBy, Long customerId, Long campaignId, String customerName,
                         String phone, String governorate, String address, LocalDate deliveryDate,
                         PaymentMethod method, BigDecimal fee, String notes, List<OrderItemRequest> items,
                         boolean storefront, BigDecimal expectedItemsTotal) {}

    private Long insert(Draft d, String historyNote) {
        Map<Long, Integer> wanted = mergeItems(d.items());
        Map<Long, ProductVariant> locked = lock(wanted.keySet());
        Map<Long, ProductRow> products = products(locked.values());

        // check everything before touching anything, so the error names every short piece at once
        List<String> short_ = new ArrayList<>();
        for (var e : wanted.entrySet()) {
            ProductVariant v = locked.get(e.getKey());
            ProductRow p = products.get(v.getProductId());
            if (d.storefront() && (p.deleted || !p.onSale)) throw conflict("القطعة \"" + p.name + "\" لم تعد متوفرة");
            if (p.deleted) throw bad("الموديل \"" + p.name + "\" محذوف ولا يمكن طلبه");
            if (v.getStockQty() < e.getValue()) short_.add(shortMessage(p.name, v, v.getStockQty()));
        }
        if (!short_.isEmpty()) throw conflict(String.join("، ", short_));

        BigDecimal itemsTotal = BigDecimal.ZERO;
        for (var e : wanted.entrySet()) {
            itemsTotal = itemsTotal.add(products.get(locked.get(e.getKey()).getProductId()).salePrice
                .multiply(BigDecimal.valueOf(e.getValue())));
        }
        if (d.expectedItemsTotal() != null && d.expectedItemsTotal().compareTo(itemsTotal) != 0) {
            throw conflict("تغيّر سعر بعض القطع. راجعي السلة قبل تأكيد الطلب");
        }
        OrderStatus status = d.method() == PaymentMethod.CLIQ ? OrderStatus.PENDING_PAYMENT : OrderStatus.PREPARING;
        PaymentStatus payment = d.method() == PaymentMethod.CLIQ ? PaymentStatus.AWAITING_TRANSFER : PaymentStatus.UNPAID;

        Long orderId = jdbc.queryForObject("""
            INSERT INTO orders (order_no, source, customer_id, created_by, ad_campaign_id, customer_name, phone,
                                governorate, address, delivery_date, status, payment_method, payment_status,
                                items_total, delivery_fee, grand_total, notes)
            VALUES (:no, :source, :customerId, :createdBy, :campaign, :name, :phone, :gov, :address, :deliveryDate,
                    :status, :method, :payment, :itemsTotal, :fee, :grand, :notes)
            RETURNING id
            """, new MapSqlParameterSource()
            .addValue("no", nextOrderNo())
            .addValue("source", d.source())
            .addValue("customerId", d.customerId(), Types.BIGINT)
            .addValue("createdBy", d.createdBy(), Types.BIGINT)
            .addValue("campaign", d.campaignId(), Types.BIGINT)
            .addValue("name", d.customerName().trim())
            .addValue("phone", d.phone())
            .addValue("gov", d.governorate().trim())
            .addValue("address", d.address().trim())
            .addValue("deliveryDate", d.deliveryDate(), Types.DATE)
            .addValue("status", status.name())
            .addValue("method", d.method().name())
            .addValue("payment", payment.name())
            .addValue("itemsTotal", itemsTotal)
            .addValue("fee", d.fee())
            .addValue("grand", itemsTotal.add(d.fee()))
            .addValue("notes", blankToNull(d.notes()), Types.VARCHAR), Long.class);

        for (var e : wanted.entrySet()) {
            ProductVariant v = locked.get(e.getKey());
            insertItem(orderId, v, products.get(v.getProductId()), e.getValue());
            moveStock(v, -e.getValue(), StockReason.ORDER_CREATED, orderId, d.createdBy(), null);
        }
        history(orderId, null, status, d.createdBy(), historyNote);
        return orderId;
    }

    @Transactional
    public OrderDetail update(Long id, OrderRequest r, AuthUser actor) {
        OrderRow o = findOrder(id, true);
        if (!o.status.editable()) {
            throw conflict("لا يمكن تعديل الطلب بعد شحنه. يمكن فقط تغيير الحالة أو الدفع أو ملاحظات التوصيل.");
        }
        String phone = checkPhone(r.phone());
        checkCampaign(r.adCampaignId());

        // ---- items: work out the difference per variant and move only that ----
        Map<Long, ItemRow> old = jdbc.query("SELECT * FROM order_items WHERE order_id = :id",
                new MapSqlParameterSource("id", id), (rs, n) -> new ItemRow(rs))
            .stream().collect(Collectors.toMap(ItemRow::variantId, Function.identity()));
        Map<Long, Integer> wanted = mergeItems(r.items());
        Set<Long> all = new TreeSet<>(old.keySet());
        all.addAll(wanted.keySet());
        Map<Long, ProductVariant> locked = lock(all);
        Map<Long, ProductRow> products = products(locked.values());

        List<String> short_ = new ArrayList<>();
        for (Long vid : wanted.keySet()) {
            ProductVariant v = locked.get(vid);
            ProductRow p = products.get(v.getProductId());
            int extra = wanted.get(vid) - (old.containsKey(vid) ? old.get(vid).qty : 0);
            // a deleted model can stay on the order or be reduced, but no more of it can be taken
            if (p.deleted && extra > 0) throw bad("الموديل \"" + p.name + "\" محذوف ولا يمكن زيادة كميته");
            if (extra > v.getStockQty()) short_.add(shortMessage(p.name, v, v.getStockQty()));
        }
        if (!short_.isEmpty()) throw conflict(String.join("، ", short_));

        List<Map<String, Object>> changes = new ArrayList<>();
        for (Long vid : all) {
            ProductVariant v = locked.get(vid);
            ItemRow before = old.get(vid);
            int oldQty = before == null ? 0 : before.qty;
            int newQty = wanted.getOrDefault(vid, 0);
            if (oldQty == newQty) continue;
            if (before == null) {
                insertItem(id, v, products.get(v.getProductId()), newQty);
            } else if (newQty == 0) {
                jdbc.update("DELETE FROM order_items WHERE id = :i", new MapSqlParameterSource("i", before.id));
            } else {
                // keep the price the customer was quoted; only the quantity changes
                jdbc.update("UPDATE order_items SET qty = :q WHERE id = :i",
                    new MapSqlParameterSource().addValue("q", newQty).addValue("i", before.id));
            }
            moveStock(v, oldQty - newQty, StockReason.ORDER_EDITED, id, actor.id(), null);
            changes.add(Map.of("variantId", vid, "from", oldQty, "to", newQty));
        }

        // ---- payment method: follow the same start rules as a new order ----
        OrderStatus status = o.status;
        PaymentStatus payment = o.paymentStatus;
        if (r.paymentMethod() != o.paymentMethod) {
            if (o.paymentStatus == PaymentStatus.PAID) {
                throw conflict("الطلب مدفوع، لا يمكن تغيير طريقة الدفع");
            }
            payment = r.paymentMethod() == PaymentMethod.CLIQ ? PaymentStatus.AWAITING_TRANSFER : PaymentStatus.UNPAID;
            if (r.paymentMethod() == PaymentMethod.COD && status == OrderStatus.PENDING_PAYMENT) {
                status = OrderStatus.PREPARING;
                history(id, o.status, status, actor.id(), "تغيير طريقة الدفع إلى الدفع عند الاستلام");
            }
        }

        BigDecimal itemsTotal = jdbc.queryForObject(
            "SELECT COALESCE(SUM(qty * unit_sale_price), 0) FROM order_items WHERE order_id = :id",
            new MapSqlParameterSource("id", id), BigDecimal.class);
        jdbc.update("""
            UPDATE orders SET customer_name = :name, phone = :phone, governorate = :gov, address = :address,
                   delivery_date = :deliveryDate, payment_method = :method, payment_status = :payment,
                   status = :status, ad_campaign_id = :campaign, notes = :notes,
                   -- a website order stays with the account it was placed from (or none, for a guest):
                   -- re-linking by phone would leak it into whoever registered that number
                   customer_id = CASE WHEN source = 'WEBSITE' THEN customer_id ELSE :customerId END,
                   items_total = :itemsTotal, delivery_fee = COALESCE(:fee, delivery_fee),
                   grand_total = :itemsTotal + COALESCE(:fee, delivery_fee), updated_at = now()
            WHERE id = :id
            """, new MapSqlParameterSource()
            .addValue("id", id)
            .addValue("name", r.customerName().trim())
            .addValue("phone", phone)
            .addValue("gov", r.governorate().trim())
            .addValue("address", r.address().trim())
            .addValue("deliveryDate", r.deliveryDate(), Types.DATE)
            .addValue("method", r.paymentMethod().name())
            .addValue("payment", payment.name())
            .addValue("status", status.name())
            .addValue("campaign", r.adCampaignId(), Types.BIGINT)
            .addValue("notes", blankToNull(r.notes()), Types.VARCHAR)
            .addValue("customerId", customerIdFor(phone), Types.BIGINT)
            .addValue("itemsTotal", itemsTotal)
            .addValue("fee", r.deliveryFee() == null ? null : r.deliveryFee().setScale(2, RoundingMode.HALF_UP),
                Types.NUMERIC));
        audit.record(actor.id(), "ORDER_EDITED", "order", id, Map.of("orderNo", o.orderNo, "items", changes));
        return get(id);
    }

    @Transactional
    public OrderDetail changeStatus(Long id, StatusRequest r, AuthUser actor) {
        OrderRow o = findOrder(id, true);
        if (r.status() == o.status) return get(id);
        if (!o.status.next().contains(r.status())) {
            throw conflict("لا يمكن نقل الطلب من \"" + label(o.status) + "\" إلى \"" + label(r.status()) + "\"");
        }
        if (r.status().stockReturned()) {
            StockReason reason = switch (r.status()) {
                case CANCELLED -> StockReason.ORDER_CANCELLED;
                case RETURNED -> StockReason.RETURNED;
                default -> StockReason.REFUSED;
            };
            restoreStock(id, reason, actor.id(), blankToNull(r.note()));
        }
        jdbc.update("UPDATE orders SET status = :s, updated_at = now() WHERE id = :id",
            new MapSqlParameterSource().addValue("s", r.status().name()).addValue("id", id));
        history(id, o.status, r.status(), actor.id(), blankToNull(r.note()));
        return get(id);
    }

    @Transactional
    public OrderDetail changePayment(Long id, PaymentRequest r, AuthUser actor) {
        OrderRow o = findOrder(id, true);
        // owner's rule: staff may confirm a payment, only the admin can take a confirmation back
        if (actor.role() != Role.ADMIN && o.paymentStatus == PaymentStatus.PAID && r.paymentStatus() != PaymentStatus.PAID) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "التراجع عن تأكيد الدفع للمدير فقط");
        }
        if (o.paymentMethod == PaymentMethod.COD && r.paymentStatus() == PaymentStatus.AWAITING_TRANSFER) {
            throw bad("\"بانتظار التحويل\" خاص بطلبات كليك");
        }
        if (o.paymentMethod == PaymentMethod.CLIQ && r.paymentStatus() == PaymentStatus.UNPAID) {
            throw bad("طلبات كليك تكون \"بانتظار التحويل\" أو \"مدفوع\"");
        }
        String proof = r.proofUrl() == null ? o.paymentProofUrl : blankToNull(r.proofUrl());
        if (proof != null && !proof.startsWith("https://") && !proof.startsWith("http://")) {
            throw bad("رابط إثبات التحويل يجب أن يبدأ بـ https://");
        }
        jdbc.update("""
            UPDATE orders SET payment_status = :p, payment_proof_url = :proof, updated_at = now() WHERE id = :id
            """, new MapSqlParameterSource().addValue("p", r.paymentStatus().name())
            .addValue("proof", proof, Types.VARCHAR).addValue("id", id));
        // a confirmed CliQ transfer releases the order to the packing table
        if (r.paymentStatus() == PaymentStatus.PAID && o.status == OrderStatus.PENDING_PAYMENT) {
            jdbc.update("UPDATE orders SET status = 'PREPARING' WHERE id = :id", new MapSqlParameterSource("id", id));
            history(id, o.status, OrderStatus.PREPARING, actor.id(), "تم تأكيد التحويل");
        }
        if (r.paymentStatus() != o.paymentStatus) {
            audit.record(actor.id(), "ORDER_PAYMENT", "order", id,
                Map.of("orderNo", o.orderNo, "from", o.paymentStatus.name(), "to", r.paymentStatus().name()));
        }
        return get(id);
    }

    /** Courier notes and the courier's charge to the store. Allowed at any status (they arrive after shipping). */
    @Transactional
    public OrderDetail changeDelivery(Long id, DeliveryRequest r, AuthUser actor) {
        findOrder(id, true);
        jdbc.update("""
            UPDATE orders SET delivery_notes = :notes, delivery_cost = :cost, updated_at = now() WHERE id = :id
            """, new MapSqlParameterSource().addValue("notes", blankToNull(r.deliveryNotes()), Types.VARCHAR)
            .addValue("cost", r.deliveryCost() == null ? null : r.deliveryCost().setScale(2, RoundingMode.HALF_UP),
                Types.NUMERIC)
            .addValue("id", id));
        return get(id);
    }

    /** Staff version of the delivery card: courier notes only. delivery_cost feeds the profit, so it stays admin-only. */
    @Transactional
    public OrderDetail changeDeliveryNotes(Long id, String notes, AuthUser actor) {
        findOrder(id, true);
        jdbc.update("UPDATE orders SET delivery_notes = :notes, updated_at = now() WHERE id = :id",
            new MapSqlParameterSource().addValue("notes", blankToNull(notes), Types.VARCHAR).addValue("id", id));
        return get(id);
    }

    /**
     * Admin: deletes now. Employee: files a DELETE_ORDER request for an admin to decide.
     * Returns true when the order was deleted, false when a request was filed.
     */
    @Transactional
    public boolean delete(Long id, String reason, AuthUser actor) {
        OrderRow o = findOrder(id, true);
        if (actor.role() == Role.ADMIN) {
            softDelete(o, actor.id(), blankToNull(reason));
            // anything still waiting on this order is settled by the admin's own delete
            jdbc.update("""
                UPDATE approval_requests SET status = 'APPROVED', decided_by = :u, decided_at = now(),
                       decision_note = 'حذفه المدير مباشرة'
                WHERE order_id = :id AND status = 'PENDING'
                """, new MapSqlParameterSource().addValue("u", actor.id()).addValue("id", id));
            return true;
        }
        if (!approvals("PENDING", id).isEmpty()) throw conflict("يوجد طلب حذف لهذا الطلب بانتظار موافقة المدير");
        if (blankToNull(reason) == null) throw bad("اكتب سبب الحذف ليراه المدير");
        jdbc.update("""
            INSERT INTO approval_requests (type, order_id, requested_by, reason)
            VALUES ('DELETE_ORDER', :id, :u, :reason)
            """, new MapSqlParameterSource().addValue("id", id).addValue("u", actor.id())
            .addValue("reason", reason.trim()));
        return false;
    }

    @Transactional
    public ApprovalDto decide(Long approvalId, DecisionRequest r, AuthUser admin) {
        var rows = jdbc.query("SELECT order_id, status FROM approval_requests WHERE id = :id FOR UPDATE",
            new MapSqlParameterSource("id", approvalId),
            (rs, n) -> new Object[]{rs.getObject("order_id"), rs.getString("status")});
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "طلب الموافقة غير موجود");
        if (!"PENDING".equals(rows.get(0)[1])) throw conflict("تم البت في هذا الطلب مسبقاً");
        Long orderId = ((Number) rows.get(0)[0]).longValue();

        if (r.approve()) {
            OrderRow o = findOrderIncludingDeleted(orderId);
            if (o.deletedAt == null) softDelete(o, admin.id(), "موافقة على طلب حذف #" + approvalId);
        }
        jdbc.update("""
            UPDATE approval_requests SET status = :s, decided_by = :u, decision_note = :note, decided_at = now()
            WHERE id = :id
            """, new MapSqlParameterSource().addValue("s", r.approve() ? "APPROVED" : "REJECTED")
            .addValue("u", admin.id()).addValue("note", blankToNull(r.note()), Types.VARCHAR)
            .addValue("id", approvalId));
        audit.record(admin.id(), r.approve() ? "APPROVAL_APPROVED" : "APPROVAL_REJECTED", "approval_request",
            approvalId, Map.of("orderId", orderId));
        return approvals(null, orderId).stream().filter(a -> a.id().equals(approvalId)).findFirst().orElseThrow();
    }

    // =====================================================================
    // helpers
    // =====================================================================

    private void softDelete(OrderRow o, Long actorId, String reason) {
        // pieces still "out" with the order go back on the shelf; cancelled/returned ones already did
        if (!o.status.stockReturned()) restoreStock(o.id, StockReason.ORDER_DELETED, actorId, reason);
        jdbc.update("UPDATE orders SET deleted_at = now(), updated_at = now() WHERE id = :id",
            new MapSqlParameterSource("id", o.id));
        audit.record(actorId, "ORDER_DELETED", "order", o.id,
            reason == null ? Map.of("orderNo", o.orderNo) : Map.of("orderNo", o.orderNo, "reason", reason));
    }

    private void restoreStock(Long orderId, StockReason reason, Long actorId, String note) {
        Map<Long, Integer> qty = new TreeMap<>();
        jdbc.query("SELECT variant_id, qty FROM order_items WHERE order_id = :id", new MapSqlParameterSource("id", orderId),
            rs -> { qty.merge(rs.getLong(1), rs.getInt(2), Integer::sum); });
        Map<Long, ProductVariant> locked = lock(qty.keySet());
        qty.forEach((vid, n) -> moveStock(locked.get(vid), n, reason, orderId, actorId, note));
    }

    private void moveStock(ProductVariant v, int delta, StockReason reason, Long orderId, Long actorId, String note) {
        if (delta == 0) return;
        int newQty = v.getStockQty() + delta;
        if (newQty < 0) throw conflict("لا يمكن أن ينزل المخزون تحت الصفر");
        v.setStockQty(newQty);
        variants.saveAndFlush(v);
        movements.save(new StockMovement(v.getId(), delta, reason, orderId, actorId, note));
    }

    private Map<Long, ProductVariant> lock(Collection<Long> ids) {
        if (ids.isEmpty()) return Map.of();
        List<ProductVariant> list = variants.lockAll(new TreeSet<>(ids));
        if (list.size() != new HashSet<>(ids).size()) throw bad("أحد المتغيرات المختارة غير موجود");
        Map<Long, ProductVariant> map = new LinkedHashMap<>();
        list.forEach(v -> map.put(v.getId(), v));
        return map;
    }

    private void insertItem(Long orderId, ProductVariant v, ProductRow p, int qty) {
        jdbc.update("""
            INSERT INTO order_items (order_id, variant_id, product_name, color, size, qty, unit_sale_price, unit_wholesale_price)
            VALUES (:o, :v, :name, :color, :size, :qty, :sale, :wholesale)
            """, new MapSqlParameterSource().addValue("o", orderId).addValue("v", v.getId())
            .addValue("name", p.name).addValue("color", v.getColor()).addValue("size", v.getSize())
            .addValue("qty", qty).addValue("sale", p.salePrice).addValue("wholesale", p.wholesalePrice));
    }

    private void history(Long orderId, OrderStatus from, OrderStatus to, Long actorId, String note) {
        jdbc.update("""
            INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note)
            VALUES (:o, :from, :to, :u, :note)
            """, new MapSqlParameterSource().addValue("o", orderId)
            .addValue("from", from == null ? null : from.name(), Types.VARCHAR).addValue("to", to.name())
            .addValue("u", actorId, Types.BIGINT).addValue("note", note, Types.VARCHAR));
    }

    /** A-YYMMDD-NNN. The upsert takes a row lock on today's counter, so concurrent orders get different numbers. */
    String nextOrderNo() {
        LocalDate today = LocalDate.now(STORE_ZONE);
        Integer n = jdbc.queryForObject("""
            INSERT INTO order_day_counters (day, last_value) VALUES (:d, 1)
            ON CONFLICT (day) DO UPDATE SET last_value = order_day_counters.last_value + 1
            RETURNING last_value
            """, new MapSqlParameterSource().addValue("d", today, Types.DATE), Integer.class);
        return "A-" + today.format(NO_DATE) + "-" + String.format("%03d", n);
    }

    private static Map<Long, Integer> mergeItems(List<OrderItemRequest> items) {
        Map<Long, Integer> m = new TreeMap<>();
        for (OrderItemRequest i : items) m.merge(i.variantId(), i.qty(), Integer::sum);
        m.values().stream().filter(q -> q > 99).findAny().ifPresent(q -> { throw bad("الحد الأقصى 99 قطعة لكل متغير"); });
        return m;
    }

    private Map<Long, ProductRow> products(Collection<ProductVariant> vs) {
        Set<Long> ids = vs.stream().map(ProductVariant::getProductId).collect(Collectors.toSet());
        if (ids.isEmpty()) return Map.of();
        Map<Long, ProductRow> m = new HashMap<>();
        jdbc.query("""
            SELECT p.id, p.name, p.sale_price, p.wholesale_price, p.deleted_at,
                   (p.status = 'ACTIVE' AND c.active) AS on_sale
            FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id IN (:ids)
            """, new MapSqlParameterSource("ids", ids), rs -> {
                m.put(rs.getLong("id"), new ProductRow(rs.getString("name"), rs.getBigDecimal("sale_price"),
                    rs.getBigDecimal("wholesale_price"), rs.getTimestamp("deleted_at") != null,
                    rs.getBoolean("on_sale")));
            });
        return m;
    }

    private Long customerIdFor(String phone) {
        return jdbc.query("""
            SELECT id FROM users WHERE phone = :p AND role = 'CUSTOMER' AND deleted_at IS NULL
            """, new MapSqlParameterSource("p", phone), rs -> rs.next() ? rs.getLong(1) : null);
    }

    private void checkCampaign(Long id) {
        if (id == null) return;
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM ad_campaigns WHERE id = :id",
            new MapSqlParameterSource("id", id), Integer.class);
        if (n == null || n == 0) throw bad("الحملة الإعلانية غير موجودة");
    }

    private static String checkPhone(String raw) {
        String p = Phones.normalize(raw);
        if (!p.matches("07\\d{8}")) throw bad("رقم الهاتف يجب أن يكون بصيغة 07XXXXXXXX");
        return p;
    }

    private String setting(String key) {
        return jdbc.query("SELECT value FROM app_settings WHERE key = :k", new MapSqlParameterSource("k", key),
            rs -> rs.next() ? rs.getString(1) : null);
    }

    private static BigDecimal deliveryFee(String raw) {
        try {
            return raw == null || raw.isBlank() ? BigDecimal.ZERO.setScale(2)
                : new BigDecimal(raw.trim()).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException e) {
            return BigDecimal.ZERO.setScale(2);
        }
    }

    private OrderRow findOrder(Long id, boolean forUpdate) {
        OrderRow o = jdbc.query("SELECT * FROM orders WHERE id = :id AND deleted_at IS NULL" + (forUpdate ? " FOR UPDATE" : ""),
            new MapSqlParameterSource("id", id), rs -> rs.next() ? new OrderRow(rs) : null);
        if (o == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "الطلب غير موجود");
        return o;
    }

    private OrderRow findOrderIncludingDeleted(Long id) {
        OrderRow o = jdbc.query("SELECT * FROM orders WHERE id = :id FOR UPDATE",
            new MapSqlParameterSource("id", id), rs -> rs.next() ? new OrderRow(rs) : null);
        if (o == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "الطلب غير موجود");
        return o;
    }

    private static String shortMessage(String product, ProductVariant v, int available) {
        return product + " (" + v.getColor() + " / " + v.getSize() + "): المتوفر " + available + " فقط";
    }

    static String label(OrderStatus s) {
        return switch (s) {
            case PENDING_PAYMENT -> "بانتظار الدفع";
            case PREPARING -> "قيد التجهيز";
            case SHIPPED -> "تم الشحن";
            case DELIVERED -> "تم التسليم";
            case CANCELLED -> "ملغي";
            case RETURNED -> "مرتجع";
            case REFUSED -> "مرفوض عند المعاينة";
        };
    }

    private static ResponseStatusException bad(String m) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, m); }
    private static ResponseStatusException conflict(String m) { return new ResponseStatusException(HttpStatus.CONFLICT, m); }

    static String blankToNull(String s) { return s == null || s.isBlank() ? null : s.trim(); }

    // ---- row holders ----
    private record ProductRow(String name, BigDecimal salePrice, BigDecimal wholesalePrice, boolean deleted,
                              boolean onSale) {}

    private record ItemRow(Long id, Long variantId, int qty) {
        ItemRow(ResultSet rs) throws SQLException { this(rs.getLong("id"), rs.getLong("variant_id"), rs.getInt("qty")); }
    }

    private static final class OrderRow {
        final Long id, customerId, createdBy, adCampaignId;
        final String orderNo, source, customerName, phone, governorate, address, paymentProofUrl, notes, deliveryNotes;
        final LocalDate deliveryDate;
        final OrderStatus status;
        final PaymentMethod paymentMethod;
        final PaymentStatus paymentStatus;
        final BigDecimal itemsTotal, deliveryFee, grandTotal, deliveryCost;
        final Instant createdAt, updatedAt, deletedAt;

        OrderRow(ResultSet rs) throws SQLException {
            id = rs.getLong("id");
            orderNo = rs.getString("order_no");
            source = rs.getString("source");
            customerId = (Long) rs.getObject("customer_id");
            createdBy = (Long) rs.getObject("created_by");
            adCampaignId = (Long) rs.getObject("ad_campaign_id");
            customerName = rs.getString("customer_name");
            phone = rs.getString("phone");
            governorate = rs.getString("governorate");
            address = rs.getString("address");
            deliveryDate = rs.getObject("delivery_date", LocalDate.class);
            status = OrderStatus.valueOf(rs.getString("status"));
            paymentMethod = PaymentMethod.valueOf(rs.getString("payment_method"));
            paymentStatus = PaymentStatus.valueOf(rs.getString("payment_status"));
            paymentProofUrl = rs.getString("payment_proof_url");
            itemsTotal = rs.getBigDecimal("items_total");
            deliveryFee = rs.getBigDecimal("delivery_fee");
            grandTotal = rs.getBigDecimal("grand_total");
            deliveryCost = rs.getBigDecimal("delivery_cost");
            notes = rs.getString("notes");
            deliveryNotes = rs.getString("delivery_notes");
            createdAt = rs.getTimestamp("created_at").toInstant();
            updatedAt = rs.getTimestamp("updated_at").toInstant();
            deletedAt = rs.getTimestamp("deleted_at") == null ? null : rs.getTimestamp("deleted_at").toInstant();
        }
    }
}
