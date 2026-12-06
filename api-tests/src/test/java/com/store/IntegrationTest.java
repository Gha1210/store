package com.store;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Duration;
import java.time.LocalDate;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartHttpServletRequest;
import org.springframework.mock.web.MockServletContext;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.RequestBuilder;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.multipart.MultipartFile;
import org.testcontainers.containers.MariaDBContainer;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/**
 * Base for API tests. MariaDB runs in Docker and the Node.js API (frontend/src/server) runs as its own
 * process against it, both started once for the whole test run; the tests call the API over HTTP.
 * Every test starts from an empty store: only the seeded categories and settings, plus one admin and
 * one employee.
 */
public abstract class IntegrationTest {

    // MariaDB like Hostinger's databases; the SQL also runs on MySQL 8.
    static final MariaDBContainer<?> DB = new MariaDBContainer<>("mariadb:11.4");
    static final String BASE;
    static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    static final JdbcTemplate JDBC;

    static {
        DB.start();
        try {
            int port;
            try (var s = new ServerSocket(0)) { port = s.getLocalPort(); }
            BASE = "http://localhost:" + port;
            File frontend = new File("../frontend").getCanonicalFile();
            File log = new File("target/node-api.log");
            log.getParentFile().mkdirs();
            var pb = new ProcessBuilder("npx", "tsx", "src/server/standalone.ts")
                .directory(frontend).redirectErrorStream(true).redirectOutput(log);
            var env = pb.environment();
            env.put("DB_URL", DB.getJdbcUrl());
            env.put("DB_USER", DB.getUsername());
            env.put("DB_PASSWORD", DB.getPassword());
            env.put("JWT_SECRET", "integration-test-secret-0123456789abcdefghij");
            env.put("STORE_TEST_HOOKS", "1");
            env.put("ADMIN_PHONE", "");
            env.put("ADMIN_PASSWORD", "");
            env.put("SUPABASE_URL", "");
            env.put("PUBLIC_BASE_URL", "http://localhost:3000");
            env.put("UPLOAD_DIR", Files.createTempDirectory("store-test-uploads").toString());
            env.put("API_PORT", String.valueOf(port));
            Process p = pb.start();
            Runtime.getRuntime().addShutdownHook(new Thread(() -> p.descendants().forEach(ProcessHandle::destroy)));
            Runtime.getRuntime().addShutdownHook(new Thread(p::destroy));
            long until = System.currentTimeMillis() + 120_000;
            while (true) {
                if (!p.isAlive()) throw new IllegalStateException("Node API exited; see " + log);
                try {
                    var r = HTTP.send(HttpRequest.newBuilder(URI.create(BASE + "/api/health")).build(),
                        HttpResponse.BodyHandlers.ofString());
                    if (r.statusCode() == 200) break;
                } catch (java.io.IOException notYet) { /* still starting */ }
                if (System.currentTimeMillis() > until) throw new IllegalStateException("Node API did not start; see " + log);
                Thread.sleep(300);
            }
            JDBC = new JdbcTemplate(new DriverManagerDataSource(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword()));
        } catch (Exception e) {
            throw new ExceptionInInitializerError(e);
        }
    }

    static final java.util.List<String> TABLES = java.util.List.of(
        "users", "employee_profiles", "work_schedules", "leave_requests", "products", "product_images",
        "product_variants", "stock_movements", "orders", "order_items", "order_status_history",
        "approval_requests", "ad_campaigns", "announcements", "audit_logs", "reviews", "complaints",
        "order_day_counters", "cash_entries", "blocked_phones");

    public static final String ADMIN_PHONE = "0790000001";
    public static final String STAFF_PHONE = "0790000002";
    public static final String PASSWORD = "test-password-123";

    protected final Mvc mvc = new Mvc();
    protected final ObjectMapper json = new ObjectMapper();
    protected final JdbcTemplate db = JDBC;
    protected final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
    protected final Throttle throttle = new Throttle();

    /** Sends a MockMvc-built request to the Node API over HTTP and answers like MockMvc's result. */
    protected static final class Mvc {
        public Performed perform(RequestBuilder builder) throws Exception {
            MockHttpServletRequest req = builder.buildRequest(new MockServletContext());
            String uri = BASE + req.getRequestURI() + (req.getQueryString() == null ? "" : "?" + req.getQueryString());
            var http = HttpRequest.newBuilder(URI.create(uri)).timeout(Duration.ofSeconds(60));
            byte[] body = req.getContentAsByteArray();
            String contentType = req.getContentType();
            if (req instanceof MockMultipartHttpServletRequest mp && !mp.getFileMap().isEmpty()) {
                String boundary = "----store-test-" + System.nanoTime();
                var out = new ByteArrayOutputStream();
                for (Map.Entry<String, MultipartFile> f : mp.getFileMap().entrySet()) {
                    out.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + f.getKey()
                        + "\"; filename=\"" + f.getValue().getOriginalFilename() + "\"\r\nContent-Type: "
                        + f.getValue().getContentType() + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
                    out.write(f.getValue().getBytes());
                    out.write("\r\n".getBytes(StandardCharsets.UTF_8));
                }
                out.write(("--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
                body = out.toByteArray();
                contentType = "multipart/form-data; boundary=" + boundary;
            }
            for (String name : Collections.list(req.getHeaderNames())) {
                String n = name.toLowerCase();
                if (n.equals("content-length") || n.equals("host") || n.equals("content-type")) continue;
                for (String v : Collections.list(req.getHeaders(name))) http.header(name, v);
            }
            if (contentType != null) http.header("Content-Type", contentType);
            http.method(req.getMethod(), body == null || body.length == 0
                ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofByteArray(body));
            HttpResponse<byte[]> r = HTTP.send(http.build(), HttpResponse.BodyHandlers.ofByteArray());
            var res = new MockHttpServletResponse();
            res.setCharacterEncoding("UTF-8");
            res.setStatus(r.statusCode());
            r.headers().map().forEach((k, vs) -> vs.forEach(v -> res.addHeader(k, v)));
            res.setCharacterEncoding("UTF-8");
            res.getOutputStream().write(r.body());
            return new Performed(req, res);
        }
    }

    protected record Performed(MockHttpServletRequest request, MockHttpServletResponse response) implements MvcResult {
        public MvcResult andReturn() { return this; }
        @Override public MockHttpServletRequest getRequest() { return request; }
        @Override public MockHttpServletResponse getResponse() { return response; }
        @Override public Object getHandler() { return null; }
        @Override public org.springframework.web.servlet.HandlerInterceptor[] getInterceptors() { return null; }
        @Override public org.springframework.web.servlet.ModelAndView getModelAndView() { return null; }
        @Override public Exception getResolvedException() { return null; }
        @Override public org.springframework.web.servlet.FlashMap getFlashMap() { return null; }
        @Override public Object getAsyncResult() { return null; }
        @Override public Object getAsyncResult(long timeToWait) { return null; }
    }

    /** The API's login throttle, cleared through a hook that only exists while STORE_TEST_HOOKS=1. */
    protected final class Throttle {
        public void clear() throws Exception {
            Res r = send(post("/api/public/test/reset-throttle"), null, null);
            if (r.status() != 200) throw new IllegalStateException("throttle reset failed: " + r.body());
        }
    }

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

    /** An employee asks to delete an order; false means it became a request for the admin. */
    protected boolean staffDeleteOrder(long orderId, String reason) throws Exception {
        Res r = staffPost("/api/staff/orders/" + orderId + "/delete", Map.of("reason", reason));
        if (r.status() != 200) throw new IllegalStateException(r.error());
        return r.body().get("deleted").asBoolean();
    }

    public record Leave(long id, String status, int days) {}

    /** The employee asks for leave from their own screen. */
    protected Leave requestLeave(LocalDate from, LocalDate to, String reason) throws Exception {
        var body = new HashMap<String, Object>();
        body.put("fromDate", from.toString());
        body.put("toDate", to.toString());
        body.put("reason", reason);
        Res r = staffPost("/api/staff/leave", body);
        if (r.status() != 200) throw new IllegalStateException(r.error());
        return new Leave(r.body().get("id").asLong(), r.body().get("status").asText(), r.body().get("days").asInt());
    }

    /** Runs the start-up admin seeder as a restart with these ADMIN_* settings would. */
    protected void runAdminSeeder(String phone, String password, String name, boolean reset) throws Exception {
        Res r = send(post("/api/public/test/seed-admin"),
            Map.of("phone", phone, "password", password, "name", name, "reset", reset), null);
        if (r.status() != 200) throw new IllegalStateException("seeder failed: " + r.body());
    }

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
