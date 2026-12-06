package com.store;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.containers.MariaDBContainer;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/**
 * Base for API tests. The whole Spring app runs (security, validation, Flyway) against a real MariaDB
 * started once in Docker for the whole test run. Every test starts from an empty store: only the seeded
 * categories and settings, plus one admin and one employee.
 */
@SpringBootTest
@AutoConfigureMockMvc
public abstract class IntegrationTest {

    // One container for every test class; Testcontainers' Ryuk removes it when the JVM exits.
    // MariaDB like Hostinger's databases; the SQL also runs on MySQL 8.
    static final MariaDBContainer<?> DB = new MariaDBContainer<>("mariadb:11.4");
    static { DB.start(); }

    static final java.util.List<String> TABLES = java.util.List.of(
        "users", "employee_profiles", "work_schedules", "leave_requests", "products", "product_images",
        "product_variants", "stock_movements", "orders", "order_items", "order_status_history",
        "approval_requests", "ad_campaigns", "announcements", "audit_logs", "reviews", "complaints",
        "order_day_counters", "cash_entries", "blocked_phones");

    public static final String ADMIN_PHONE = "0790000001";
    public static final String STAFF_PHONE = "0790000002";
    public static final String PASSWORD = "test-password-123";

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry r) throws Exception {
        r.add("spring.datasource.url", DB::getJdbcUrl);
        r.add("spring.datasource.username", DB::getUsername);
        r.add("spring.datasource.password", DB::getPassword);
        r.add("app.jwt.secret", () -> "integration-test-secret-0123456789abcdefghij");
        r.add("app.admin.phone", () -> "");
        r.add("app.storage.supabase-url", () -> "");
        String uploads = Files.createTempDirectory("store-test-uploads").toString();
        r.add("app.storage.local-dir", () -> uploads);
    }

    @Autowired protected MockMvc mvc;
    @Autowired protected ObjectMapper json;
    @Autowired protected JdbcTemplate db;
    @Autowired protected PasswordEncoder encoder;
    @Autowired protected com.store.auth.LoginThrottle throttle;

    protected long adminId;
    protected long staffId;
    private final Map<String, String> tokens = new java.util.HashMap<>();

    @BeforeEach
    void resetDatabase() throws Exception {
        // TRUNCATE refuses tables other tables point at, so switch the checks off on one connection
        db.execute((org.springframework.jdbc.core.ConnectionCallback<Void>) c -> {
            try (var st = c.createStatement()) {
                st.execute("SET FOREIGN_KEY_CHECKS = 0");
                for (String t : TABLES) st.execute("TRUNCATE TABLE " + t);
                st.execute("SET FOREIGN_KEY_CHECKS = 1");
            }
            return null;
        });
        db.update("UPDATE app_settings SET value = '0.00' WHERE `key` = 'delivery_fee'");
        db.update("UPDATE app_settings SET value = '' WHERE `key` = 'cliq_alias'");
        db.update("UPDATE app_settings SET value = '0777208145' WHERE `key` = 'store_whatsapp'");
        db.update("UPDATE app_settings SET value = '2' WHERE `key` = 'max_open_orders'");
        adminId = createUser("ADMIN", "Test Admin", ADMIN_PHONE);
        staffId = createUser("EMPLOYEE", "Test Staff", STAFF_PHONE);
        tokens.clear();
        throttle.clear();
    }

    protected long createUser(String role, String name, String phone) {
        return insertId("""
            INSERT INTO users (role, full_name, phone, password_hash) VALUES (?, ?, ?, ?)
            """, role, name, phone, encoder.encode(PASSWORD));
    }

    /** Runs an INSERT and returns the id it created. */
    protected long insertId(String sql, Object... args) {
        var keys = new org.springframework.jdbc.support.GeneratedKeyHolder();
        db.update(c -> {
            var ps = c.prepareStatement(sql, java.sql.Statement.RETURN_GENERATED_KEYS);
            for (int i = 0; i < args.length; i++) ps.setObject(i + 1, args[i]);
            return ps;
        }, keys);
        return keys.getKey().longValue();
    }

    // ------------------------------------------------------------------ HTTP helpers

    /** Status code plus parsed JSON body (null when empty). */
    public record Res(int status, JsonNode body) {
        public String error() { return body == null || !body.has("error") ? null : body.get("error").asText(); }
    }

    protected String token(String phone) throws Exception {
        String t = tokens.get(phone);
        if (t != null) return t;
        Res r = send(post("/api/auth/login"), Map.of("phone", phone, "password", PASSWORD), null);
        if (r.status() != 200) throw new IllegalStateException("login failed for " + phone + ": " + r.body());
        t = r.body().get("token").asText();
        tokens.put(phone, t);
        return t;
    }

    protected Res send(MockHttpServletRequestBuilder req, Object body, String bearer) throws Exception {
        if (bearer != null) req.header("Authorization", "Bearer " + bearer);
        if (body != null) {
            req.contentType(MediaType.APPLICATION_JSON)
               .content(body instanceof String s ? s : json.writeValueAsString(body));
        }
        MvcResult res = mvc.perform(req).andReturn();
        String text = res.getResponse().getContentAsString(StandardCharsets.UTF_8);
        return new Res(res.getResponse().getStatus(), text.isBlank() ? null : json.readTree(text));
    }

    protected Res adminGet(String path) throws Exception { return send(get(path), null, token(ADMIN_PHONE)); }
    protected Res adminPost(String path, Object body) throws Exception { return send(post(path), body, token(ADMIN_PHONE)); }
    protected Res adminPut(String path, Object body) throws Exception { return send(put(path), body, token(ADMIN_PHONE)); }
    protected Res adminDelete(String path) throws Exception { return send(delete(path), null, token(ADMIN_PHONE)); }
    protected Res staffGet(String path) throws Exception { return send(get(path), null, token(STAFF_PHONE)); }
    protected Res staffPost(String path, Object body) throws Exception { return send(post(path), body, token(STAFF_PHONE)); }
    protected Res staffPut(String path, Object body) throws Exception { return send(put(path), body, token(STAFF_PHONE)); }

    // ------------------------------------------------------------------ data helpers

    /** Creates an ACTIVE product with one variant and returns the variant id. */
    protected long product(String name, String wholesale, String sale, String color, String size, int qty) throws Exception {
        Res r = adminPost("/api/admin/products", Map.of(
            "categoryId", 1, "name", name, "wholesalePrice", wholesale, "salePrice", sale, "status", "ACTIVE",
            "variants", java.util.List.of(Map.of("color", color, "size", size, "initialQty", qty))));
        if (r.status() != 200) throw new IllegalStateException("product create failed: " + r.body());
        return r.body().get("variants").get(0).get("id").asLong();
    }

    protected long productId(long variantId) {
        return db.queryForObject("SELECT product_id FROM product_variants WHERE id = ?", Long.class, variantId);
    }

    protected int stock(long variantId) {
        return db.queryForObject("SELECT stock_qty FROM product_variants WHERE id = ?", Integer.class, variantId);
    }

    /** Stock must always equal the sum of its movement log. */
    protected int variantsOutOfStepWithLog() {
        return db.queryForObject("""
            SELECT COUNT(*) FROM product_variants v
            WHERE v.stock_qty <> COALESCE((SELECT SUM(delta) FROM stock_movements m WHERE m.variant_id = v.id), 0)
            """, Integer.class);
    }

    protected Map<String, Object> order(String payment, Object... variantQtyPairs) {
        var items = new java.util.ArrayList<Map<String, Object>>();
        for (int i = 0; i < variantQtyPairs.length; i += 2) {
            items.add(Map.of("variantId", variantQtyPairs[i], "qty", variantQtyPairs[i + 1]));
        }
        return Map.of("customerName", "زبونة", "phone", "0791234567", "governorate", "عمّان",
            "address", "شارع الجامعة", "paymentMethod", payment, "items", items);
    }

    protected long createOrder(String payment, Object... variantQtyPairs) throws Exception {
        Res r = adminPost("/api/admin/orders", order(payment, variantQtyPairs));
        if (r.status() != 200) throw new IllegalStateException("order create failed: " + r.body());
        return r.body().get("id").asLong();
    }

    protected Res status(long orderId, String status) throws Exception {
        return adminPost("/api/admin/orders/" + orderId + "/status", Map.of("status", status));
    }
}
