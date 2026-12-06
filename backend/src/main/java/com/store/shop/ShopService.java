package com.store.shop;

import com.store.auth.AuthController.LoginResponse;
import com.store.common.Like;
import com.store.order.OrderService;
import com.store.order.PaymentMethod;
import com.store.security.JwtService;
import com.store.shop.ShopDtos.*;
import com.store.user.Phones;
import com.store.user.Role;
import com.store.user.User;
import com.store.user.UserRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Types;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * The customer side: catalog reads, checkout, order tracking and customer accounts.
 * Every answer is built here from columns that are safe to show the public.
 */
@Service
public class ShopService {

    public static final List<String> GOVERNORATES = List.of(
        "عمّان", "إربد", "الزرقاء", "البلقاء", "مادبا", "جرش", "عجلون", "المفرق", "الكرك", "الطفيلة", "معان", "العقبة");

    /** Customers never see the real count above this; enough to choose a quantity. */
    static final int AVAILABLE_CAP = 10;

    /** Open = the parcel has not reached its end yet. */
    private static final String OPEN_STATUSES = "('PENDING_PAYMENT', 'PREPARING', 'SHIPPED')";

    /** Same folding on both sides of a search: hamza forms → ا, ة → ه, ى → ي, tatweel dropped. */
    private static final String FOLD_FROM = "أإآٱةىـ";
    private static final String FOLD_TO = "ااااهي";

    /** SQL for fold(): MySQL has no translate(), so one REPLACE per letter (a letter with no partner is dropped). */
    static String foldSql(String expr) {
        String sql = expr;
        for (int i = 0; i < FOLD_FROM.length(); i++) {
            String to = i < FOLD_TO.length() ? String.valueOf(FOLD_TO.charAt(i)) : "";
            sql = "REPLACE(" + sql + ", '" + FOLD_FROM.charAt(i) + "', '" + to + "')";
        }
        return sql;
    }

    /** First image of a product, preferring the front shot. */
    private static final String FIRST_IMAGE = """
        (SELECT im.url FROM product_images im WHERE im.product_id = p.id
          ORDER BY (im.kind = 'FRONT') DESC, im.sort_order, im.id LIMIT 1)""";

    private final NamedParameterJdbcTemplate jdbc;
    private final OrderService orders;
    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final JwtService jwt;

    public ShopService(NamedParameterJdbcTemplate jdbc, OrderService orders, UserRepository users,
                       PasswordEncoder encoder, JwtService jwt) {
        this.jdbc = jdbc;
        this.orders = orders;
        this.users = users;
        this.encoder = encoder;
        this.jwt = jwt;
    }

    // =====================================================================
    // catalog
    // =====================================================================

    public ShopMeta meta() {
        Map<String, String> s = settings();
        return new ShopMeta(money(s.get("delivery_fee")), blankToNull(s.get("cliq_alias")),
            blankToNull(s.get("store_whatsapp")), GOVERNORATES, categories());
    }

    public List<ShopCategory> categories() {
        return jdbc.query("""
            SELECT c.id, c.name, c.slug FROM categories c WHERE c.active ORDER BY c.sort_order, c.id
            """, (rs, n) -> new ShopCategory(rs.getLong("id"), rs.getString("name"), rs.getString("slug")));
    }

    /**
     * Products on sale. category = slug (unknown slug → empty page), q = name/description/colour search,
     * sort = new (default) | price_asc | price_desc. Sold-out pieces always come after the ones in stock.
     */
    public ProductPage products(String category, String q, String sort, int page, int size) {
        int safeSize = Math.min(Math.max(size, 1), 48);
        int safePage = Math.max(page, 0);
        String order = switch (sort == null ? "" : sort) {
            case "price_asc" -> "p.sale_price ASC, p.id DESC";
            case "price_desc" -> "p.sale_price DESC, p.id DESC";
            default -> "p.created_at DESC, p.id DESC";
        };
        String where = """
            FROM products p JOIN categories c ON c.id = p.category_id AND c.active
            WHERE p.deleted_at IS NULL AND p.status = 'ACTIVE'
              AND (:category IS NULL OR c.slug = :category)
              AND (:q IS NULL
            """
            + "       OR " + foldSql("lower(p.name)") + " LIKE :q\n"
            + "       OR " + foldSql("lower(COALESCE(p.description, ''))") + " LIKE :q\n"
            + "       OR " + foldSql("lower(c.name)") + " LIKE :q\n"
            + "       OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id\n"
            + "                  AND " + foldSql("lower(v.color)") + " LIKE :q))\n";
        var params = new MapSqlParameterSource()
            .addValue("category", blankToNull(category), Types.VARCHAR)
            .addValue("q", Like.contains(fold(q)), Types.VARCHAR)
            .addValue("limit", safeSize).addValue("offset", safePage * safeSize);
        Long total = jdbc.queryForObject("SELECT COUNT(*) " + where, params, Long.class);
        List<ProductCard> rows = jdbc.query("""
            SELECT p.id, p.name, p.sale_price, c.slug, c.name AS category_name,
                   """ + FIRST_IMAGE + """
                    AS image_url,
                   (SELECT im.url FROM product_images im WHERE im.product_id = p.id
                     ORDER BY (im.kind = 'FRONT') DESC, im.sort_order, im.id LIMIT 1 OFFSET 1) AS hover_url,
                   (SELECT GROUP_CONCAT(DISTINCT v.color ORDER BY v.color SEPARATOR '|') FROM product_variants v WHERE v.product_id = p.id) AS colors,
                   EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.stock_qty > 0) AS in_stock
            """ + where + " ORDER BY in_stock DESC, " + order + " LIMIT :limit OFFSET :offset",
            params, (rs, n) -> new ProductCard(rs.getLong("id"), rs.getString("name"), rs.getBigDecimal("sale_price"),
                rs.getString("slug"), rs.getString("category_name"), rs.getString("image_url"),
                rs.getString("hover_url"), splitColors(rs.getString("colors")), rs.getBoolean("in_stock")));
        return new ProductPage(rows, total == null ? 0 : total, safePage, safeSize);
    }

    public ProductView product(Long id) {
        var p = new MapSqlParameterSource("id", id);
        List<ProductView> found = jdbc.query("""
            SELECT p.id, p.name, p.description, p.sale_price, c.id AS cid, c.name AS cname, c.slug
            FROM products p JOIN categories c ON c.id = p.category_id AND c.active
            WHERE p.id = :id AND p.deleted_at IS NULL AND p.status = 'ACTIVE'
            """, p, (rs, n) -> new ProductView(rs.getLong("id"), rs.getString("name"), rs.getString("description"),
                rs.getBigDecimal("sale_price"), new ShopCategory(rs.getLong("cid"), rs.getString("cname"),
                rs.getString("slug")), null, null, false));
        if (found.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "هذه القطعة غير متوفرة");
        ProductView base = found.get(0);
        List<ShopImage> images = jdbc.query("""
            SELECT kind, color, url FROM product_images WHERE product_id = :id
            ORDER BY (kind = 'FRONT') DESC, sort_order, id
            """, p, (rs, n) -> new ShopImage(rs.getString("kind"), rs.getString("color"), rs.getString("url")));
        List<ShopVariant> variants = jdbc.query("""
            SELECT id, color, size, stock_qty, low_stock_threshold FROM product_variants WHERE product_id = :id
            ORDER BY color,
                     CASE upper(size) WHEN 'XS' THEN 1 WHEN 'S' THEN 2 WHEN 'M' THEN 3 WHEN 'L' THEN 4
                          WHEN 'XL' THEN 5 WHEN 'XXL' THEN 6 WHEN '2XL' THEN 6 WHEN 'XXXL' THEN 7 WHEN '3XL' THEN 7
                          ELSE 50 END,
                     size, id
            """, p, (rs, n) -> {
                int stock = rs.getInt("stock_qty");
                return new ShopVariant(rs.getLong("id"), rs.getString("color"), rs.getString("size"),
                    Math.min(stock, AVAILABLE_CAP), stock > 0 && stock <= rs.getInt("low_stock_threshold"));
            });
        return new ProductView(base.id(), base.name(), base.description(), base.salePrice(), base.category(),
            images, variants, variants.stream().anyMatch(v -> v.available() > 0));
    }

    // =====================================================================
    // checkout and tracking
    // =====================================================================

    /**
     * Places a website order. Blocked phones are refused, and one phone may have at most max_open_orders
     * website orders open at once. An advisory lock on the phone makes two quick submits from the same
     * number wait for each other, so both cannot slip under the limit.
     *
     * @param customerId the signed-in customer (their order shows under "my orders"), or null for a guest
     */
    @Transactional
    public ShopOrder checkout(CheckoutRequest r, Long customerId) {
        String phone = Phones.normalize(r.phone());
        if (!phone.matches("07\\d{8}")) throw bad("رقم الهاتف يجب أن يكون بصيغة 07XXXXXXXX");
        String gov = governorate(r.governorate());
        if (gov == null) throw bad("اختاري المحافظة من القائمة");

        // one checkout per phone at a time: the row lock is held until this transaction ends
        var lock = new MapSqlParameterSource("p", phone);
        jdbc.update("INSERT IGNORE INTO checkout_locks (phone) VALUES (:p)", lock);
        jdbc.queryForObject("SELECT 1 FROM checkout_locks WHERE phone = :p FOR UPDATE", lock, Integer.class);
        if (isBlocked(phone)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                "لا يمكن استقبال طلبات من هذا الرقم عبر الموقع. تواصلي معنا على واتساب.");
        }
        int limit = maxOpenOrders();
        if (limit > 0) {
            Integer open = jdbc.queryForObject("SELECT COUNT(*) FROM orders WHERE phone = :p AND source = 'WEBSITE'"
                + " AND deleted_at IS NULL AND status IN " + OPEN_STATUSES, new MapSqlParameterSource("p", phone),
                Integer.class);
            if (open != null && open >= limit) {
                String count = open == 1 ? "طلب واحد" : open == 2 ? "طلبان" : open <= 10 ? open + " طلبات" : open + " طلباً";
                throw conflict("لديك " + count + " قيد التنفيذ. "
                    + "يمكنك طلب المزيد بعد وصولها، أو تواصلي معنا على واتساب.");
            }
        }
        BigDecimal expected = r.expectedItemsTotal() == null ? null : r.expectedItemsTotal().setScale(2, RoundingMode.HALF_UP);
        Long id = orders.createFromWebsite(r.customerName(), phone, gov, r.address(), r.paymentMethod(), r.notes(),
            r.items(), customerId, expected);
        return order(id);
    }

    /** Order number + the phone on the order. Both must match; the answer never says which one was wrong. */
    public ShopOrder track(TrackRequest r) {
        Long id = jdbc.query("""
            SELECT id FROM orders WHERE upper(order_no) = upper(:no) AND phone = :p AND deleted_at IS NULL
            """, new MapSqlParameterSource().addValue("no", r.orderNo().trim()).addValue("p", Phones.normalize(r.phone())),
            rs -> rs.next() ? rs.getLong(1) : null);
        if (id == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "لم نجد طلباً بهذا الرقم وهذا الهاتف");
        return order(id);
    }

    /** Website orders the customer placed while signed in, newest first. */
    public List<ShopOrderSummary> myOrders(Long customerId) {
        return jdbc.query("""
            SELECT o.order_no, o.status, o.payment_method, o.payment_status, o.grand_total, o.created_at,
                   (SELECT COALESCE(SUM(i.qty), 0) FROM order_items i WHERE i.order_id = o.id) AS item_count,
                   (SELECT im.url FROM order_items i JOIN product_variants v ON v.id = i.variant_id
                      JOIN product_images im ON im.product_id = v.product_id
                     WHERE i.order_id = o.id
                     ORDER BY i.id, (im.color = i.color) DESC, (im.kind = 'FRONT') DESC, im.sort_order, im.id
                     LIMIT 1) AS image_url
            FROM orders o
            WHERE o.customer_id = :c AND o.source = 'WEBSITE' AND o.deleted_at IS NULL
            ORDER BY o.created_at DESC, o.id DESC LIMIT 100
            """, new MapSqlParameterSource("c", customerId), (rs, n) -> new ShopOrderSummary(
                rs.getString("order_no"), rs.getString("status"), rs.getString("payment_method"),
                rs.getString("payment_status"), rs.getLong("item_count"), rs.getBigDecimal("grand_total"),
                rs.getTimestamp("created_at").toInstant(), rs.getString("image_url")));
    }

    public ShopOrder myOrder(Long customerId, String orderNo) {
        Long id = jdbc.query("""
            SELECT id FROM orders WHERE upper(order_no) = upper(:no) AND customer_id = :c
              AND source = 'WEBSITE' AND deleted_at IS NULL
            """, new MapSqlParameterSource().addValue("no", orderNo.trim()).addValue("c", customerId),
            rs -> rs.next() ? rs.getLong(1) : null);
        if (id == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "الطلب غير موجود");
        return order(id);
    }

    private ShopOrder order(Long id) {
        var p = new MapSqlParameterSource("id", id);
        List<ShopOrderItem> items = jdbc.query("""
            SELECT i.product_name, i.color, i.size, i.qty, i.unit_sale_price, v.product_id,
                   (SELECT im.url FROM product_images im WHERE im.product_id = v.product_id
                     ORDER BY (im.color = i.color) DESC, (im.kind = 'FRONT') DESC, im.sort_order, im.id
                     LIMIT 1) AS image_url
            FROM order_items i JOIN product_variants v ON v.id = i.variant_id
            WHERE i.order_id = :id ORDER BY i.id
            """, p, (rs, n) -> new ShopOrderItem(rs.getLong("product_id"), rs.getString("product_name"),
                rs.getString("color"), rs.getString("size"), rs.getInt("qty"), rs.getBigDecimal("unit_sale_price"),
                rs.getBigDecimal("unit_sale_price").multiply(BigDecimal.valueOf(rs.getInt("qty"))),
                rs.getString("image_url")));
        List<ShopStep> steps = jdbc.query("""
            SELECT to_status, changed_at FROM order_status_history WHERE order_id = :id ORDER BY changed_at, id
            """, p, (rs, n) -> new ShopStep(rs.getString("to_status"), rs.getTimestamp("changed_at").toInstant()));
        Map<String, String> s = settings();
        return jdbc.query("SELECT * FROM orders WHERE id = :id", p, (rs, n) -> {
            boolean awaitingTransfer = "CLIQ".equals(rs.getString("payment_method"))
                && "AWAITING_TRANSFER".equals(rs.getString("payment_status"))
                && "PENDING_PAYMENT".equals(rs.getString("status"));
            return new ShopOrder(rs.getString("order_no"), rs.getString("status"), rs.getString("payment_method"),
                rs.getString("payment_status"), rs.getString("customer_name"), rs.getString("phone"),
                rs.getString("governorate"), rs.getString("address"),
                "WEBSITE".equals(rs.getString("source")) ? rs.getString("notes") : null,   // staff notes stay internal
                items, rs.getBigDecimal("items_total"), rs.getBigDecimal("delivery_fee"),
                rs.getBigDecimal("grand_total"), rs.getTimestamp("created_at").toInstant(), steps,
                awaitingTransfer ? blankToNull(s.get("cliq_alias")) : null, blankToNull(s.get("store_whatsapp")));
        }).get(0);
    }

    // =====================================================================
    // customer accounts
    // =====================================================================

    @Transactional
    public LoginResponse register(RegisterRequest r) {
        String phone = Phones.normalize(r.phone());
        if (!phone.matches("07\\d{8}")) throw bad("رقم الهاتف يجب أن يكون بصيغة 07XXXXXXXX");
        if (isBlocked(phone)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "لا يمكن فتح حساب بهذا الرقم. تواصلي معنا على واتساب.");
        }
        // phone is UNIQUE across all users, deleted ones included
        Integer taken = jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE phone = :p",
            new MapSqlParameterSource("p", phone), Integer.class);
        if (taken != null && taken > 0) throw conflict("هذا الرقم لديه حساب. سجّلي الدخول بكلمة السر.");
        User u = new User();
        u.setRole(Role.CUSTOMER);
        u.setFullName(r.fullName().trim());
        u.setPhone(phone);
        u.setPasswordHash(encoder.encode(r.password()));
        u = users.saveAndFlush(u);
        return new LoginResponse(jwt.generate(u), u.getRole().name(), u.getFullName());
    }

    public Profile profile(Long customerId) {
        User u = users.findById(customerId).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        return new Profile(u.getFullName(), u.getPhone());
    }

    @Transactional
    public Profile updateProfile(Long customerId, ProfileRequest r) {
        User u = users.findById(customerId).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        u.setFullName(r.fullName().trim());
        users.save(u);
        return new Profile(u.getFullName(), u.getPhone());
    }

    // =====================================================================
    // helpers
    // =====================================================================

    boolean isBlocked(String phone) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM blocked_phones WHERE phone = :p",
            new MapSqlParameterSource("p", phone), Integer.class);
        return n != null && n > 0;
    }

    private int maxOpenOrders() {
        try {
            return Math.max(0, Integer.parseInt(settings().getOrDefault("max_open_orders", "0").trim()));
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private Map<String, String> settings() {
        Map<String, String> s = new HashMap<>();
        jdbc.query("SELECT `key`, value FROM app_settings", rs -> { s.put(rs.getString(1), rs.getString(2)); });
        return s;
    }

    /** The list's spelling of a governorate typed with or without shadda/hamza ("عمان" → "عمّان"), or null. */
    static String governorate(String raw) {
        String typed = fold(raw.replaceAll("[\\u064B-\\u0652]", ""));
        for (String g : GOVERNORATES) {
            if (fold(g.replaceAll("[\\u064B-\\u0652]", "")).equals(typed)) return g;
        }
        return null;
    }

    static String fold(String raw) {
        if (raw == null) return null;
        StringBuilder sb = new StringBuilder();
        for (char c : raw.trim().toLowerCase(Locale.ROOT).toCharArray()) {
            int i = FOLD_FROM.indexOf(c);
            if (i < 0) sb.append(c);
            else if (i < FOLD_TO.length()) sb.append(FOLD_TO.charAt(i));
        }
        return sb.toString();
    }

    private static List<String> splitColors(String joined) {
        return joined == null || joined.isEmpty() ? List.of() : List.of(joined.split("\\|"));
    }

    private static BigDecimal money(String raw) {
        try {
            return raw == null || raw.isBlank() ? BigDecimal.ZERO.setScale(2) : new BigDecimal(raw.trim()).setScale(2, RoundingMode.HALF_UP);
        } catch (NumberFormatException e) {
            return BigDecimal.ZERO.setScale(2);
        }
    }

    private static String blankToNull(String s) { return s == null || s.isBlank() ? null : s.trim(); }
    private static ResponseStatusException bad(String m) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, m); }
    private static ResponseStatusException conflict(String m) { return new ResponseStatusException(HttpStatus.CONFLICT, m); }
}
