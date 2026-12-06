package com.store.shop;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.store.IntegrationTest;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The storefront (/api/public/**), customer accounts (/api/customer/**) and blocked phones. */
class ShopIT extends IntegrationTest {

    private static final String GUEST_PHONE = "0781112233";

    // ------------------------------------------------------------------ helpers

    private Res guestGet(String path) throws Exception { return send(get(path), null, null); }
    private Res guestPost(String path, Object body) throws Exception { return send(post(path), body, null); }

    private Map<String, Object> checkout(String phone, String payment, Object... variantQtyPairs) {
        var items = new ArrayList<Map<String, Object>>();
        for (int i = 0; i < variantQtyPairs.length; i += 2) {
            items.add(Map.of("variantId", variantQtyPairs[i], "qty", variantQtyPairs[i + 1]));
        }
        return Map.of("customerName", "ليلى", "phone", phone, "governorate", "إربد",
            "address", "شارع الجامعة، عمارة 4", "paymentMethod", payment, "items", items);
    }

    private Res placeOrder(String phone, long variantId, int qty, String bearer) throws Exception {
        return send(post("/api/public/orders"), checkout(phone, "COD", variantId, qty), bearer);
    }

    private String register(String name, String phone) throws Exception {
        Res r = guestPost("/api/public/register", Map.of("fullName", name, "phone", phone, "password", PASSWORD));
        assertThat(r.status()).as(String.valueOf(r.body())).isEqualTo(200);
        assertThat(r.body().get("role").asText()).isEqualTo("CUSTOMER");
        return r.body().get("token").asText();
    }

    private List<String> names(JsonNode page) {
        List<String> out = new ArrayList<>();
        page.get("items").forEach(i -> out.add(i.get("name").asText()));
        return out;
    }

    // ------------------------------------------------------------------ catalog

    @Test
    void catalogShowsOnlyActiveProductsAndNeverWholesalePrices() throws Exception {
        long visible = product("فستان صيفي", "7.35", "20.00", "أحمر", "M", 4);
        long hidden = product("بلوزة مخفية", "5", "12", "أبيض", "S", 3);
        long deleted = product("جاكيت محذوف", "9", "30", "أسود", "L", 2);
        db.update("UPDATE products SET status = 'HIDDEN' WHERE id = ?", productId(hidden));
        db.update("UPDATE products SET deleted_at = now() WHERE id = ?", productId(deleted));

        Res list = guestGet("/api/public/products");
        assertThat(list.status()).isEqualTo(200);
        assertThat(names(list.body())).containsExactly("فستان صيفي");
        assertThat(list.body().get("items").get(0).get("colors").get(0).asText()).isEqualTo("أحمر");

        for (String path : List.of("/api/public/products", "/api/public/products/" + productId(visible),
                                   "/api/public/meta", "/api/public/categories")) {
            Res r = guestGet(path);
            assertThat(r.status()).as(path).isEqualTo(200);
            assertThat(r.body().toString()).as(path).doesNotContain("wholesale", "7.35", "stockQty");
        }
        assertThat(guestGet("/api/public/products/" + productId(hidden)).status()).isEqualTo(404);
        assertThat(guestGet("/api/public/products/" + productId(deleted)).status()).isEqualTo(404);

        // a whole category switched off takes its products off the shop too
        db.update("UPDATE categories SET active = FALSE WHERE id = 1");
        assertThat(names(guestGet("/api/public/products").body())).isEmpty();
        assertThat(guestGet("/api/public/products/" + productId(visible)).status()).isEqualTo(404);
    }

    @Test
    void productPageCapsTheStockItShowsAndFlagsTheLastFew() throws Exception {
        long v = product("عباية", "10", "35", "كحلي", "L", 40);
        long pid = productId(v);
        long low = db.queryForObject("""
            INSERT INTO product_variants (product_id, color, size, stock_qty) VALUES (?, 'كحلي', 'S', 1) RETURNING id
            """, Long.class, pid);
        db.update("INSERT INTO product_variants (product_id, color, size, stock_qty) VALUES (?, 'كحلي', 'M', 0)", pid);

        JsonNode p = guestGet("/api/public/products/" + pid).body();
        assertThat(p.get("inStock").asBoolean()).isTrue();
        JsonNode vs = p.get("variants");
        // sizes in wearing order, not alphabetical
        assertThat(List.of(vs.get(0).get("size").asText(), vs.get(1).get("size").asText(), vs.get(2).get("size").asText()))
            .containsExactly("S", "M", "L");
        assertThat(vs.get(0).get("id").asLong()).isEqualTo(low);
        assertThat(vs.get(0).get("available").asInt()).isEqualTo(1);
        assertThat(vs.get(0).get("lowStock").asBoolean()).isTrue();
        assertThat(vs.get(1).get("available").asInt()).isZero();
        assertThat(vs.get(2).get("available").asInt()).isEqualTo(ShopService.AVAILABLE_CAP);
        assertThat(vs.get(2).get("lowStock").asBoolean()).isFalse();
    }

    @Test
    void searchFoldsArabicLettersAndFiltersByCategory() throws Exception {
        product("فستان أنيق", "5", "20", "زهري", "M", 2);
        long soldOut = product("فستان سهرة", "5", "40", "أسود", "M", 0);
        product("جاكيت جينز", "5", "25", "أزرق", "L", 1);
        db.update("UPDATE products SET category_id = 2 WHERE name = 'جاكيت جينز'");
        String cat2 = db.queryForObject("SELECT slug FROM categories WHERE id = 2", String.class);

        // "انيق" without the hamza still finds "أنيق"
        assertThat(names(guestGet("/api/public/products?q=انيق").body())).containsExactly("فستان أنيق");
        // colour search
        assertThat(names(guestGet("/api/public/products?q=ازرق").body())).containsExactly("جاكيت جينز");
        // sold out comes last even when it is the most expensive
        assertThat(names(guestGet("/api/public/products?q=فستان&sort=price_desc").body()))
            .containsExactly("فستان أنيق", "فستان سهرة");
        assertThat(guestGet("/api/public/products?q=فستان").body().get("items").get(1).get("inStock").asBoolean()).isFalse();
        assertThat(names(guestGet("/api/public/products?category=" + cat2).body())).containsExactly("جاكيت جينز");
        assertThat(names(guestGet("/api/public/products?category=no-such-slug").body())).isEmpty();
        // a typed % is searched literally, not as "anything"
        assertThat(names(guestGet("/api/public/products?q=%25").body())).isEmpty();
        assertThat(soldOut).isPositive();
    }

    // ------------------------------------------------------------------ checkout

    @Test
    void guestCheckoutTakesStockAndUsesTheStoreDeliveryFee() throws Exception {
        db.update("UPDATE app_settings SET value = '3.00' WHERE key = 'delivery_fee'");
        long v = product("بلوزة", "6", "15.50", "أبيض", "M", 5);

        Res r = guestPost("/api/public/orders", Map.of(
            "customerName", "ليلى", "phone", "+962 78 111 2233", "governorate", "إربد", "address", "شارع الجامعة",
            "paymentMethod", "COD", "notes", "الرجاء الاتصال قبل التوصيل", "expectedItemsTotal", "31.00",
            "items", List.of(Map.of("variantId", v, "qty", 2))));
        assertThat(r.status()).as(String.valueOf(r.body())).isEqualTo(200);
        JsonNode o = r.body();
        assertThat(o.get("orderNo").asText()).matches("A-\\d{6}-001");
        assertThat(o.get("status").asText()).isEqualTo("PREPARING");
        assertThat(o.get("phone").asText()).isEqualTo(GUEST_PHONE);
        assertThat(o.get("itemsTotal").decimalValue()).isEqualByComparingTo("31.00");
        assertThat(o.get("deliveryFee").decimalValue()).isEqualByComparingTo("3.00");
        assertThat(o.get("grandTotal").decimalValue()).isEqualByComparingTo("34.00");
        assertThat(o.get("cliqAlias").isNull()).isTrue();
        assertThat(o.toString()).doesNotContain("wholesale", "createdBy", "deliveryCost");
        assertThat(stock(v)).isEqualTo(3);
        assertThat(variantsOutOfStepWithLog()).isZero();

        // the admin sees it as a website order nobody on staff entered
        long id = db.queryForObject("SELECT id FROM orders WHERE order_no = ?", Long.class, o.get("orderNo").asText());
        JsonNode admin = adminGet("/api/admin/orders/" + id).body();
        assertThat(admin.get("source").asText()).isEqualTo("WEBSITE");
        assertThat(admin.get("createdById").isNull()).isTrue();
        assertThat(admin.get("customerId").isNull()).isTrue();
        assertThat(admin.get("history").get(0).get("note").asText()).isEqualTo("طلب من الموقع");
    }

    @Test
    void cliqCheckoutWaitsForTheTransferAndShowsTheAlias() throws Exception {
        db.update("UPDATE app_settings SET value = 'AYLASTORE' WHERE key = 'cliq_alias'");
        long v = product("فستان", "6", "20", "أخضر", "S", 2);
        Res r = guestPost("/api/public/orders", checkout(GUEST_PHONE, "CLIQ", v, 1));
        assertThat(r.body().get("status").asText()).isEqualTo("PENDING_PAYMENT");
        assertThat(r.body().get("paymentStatus").asText()).isEqualTo("AWAITING_TRANSFER");
        assertThat(r.body().get("cliqAlias").asText()).isEqualTo("AYLASTORE");

        // once the transfer is confirmed the alias is no longer shown
        long id = db.queryForObject("SELECT id FROM orders", Long.class);
        adminPost("/api/admin/orders/" + id + "/payment", Map.of("paymentStatus", "PAID"));
        Res t = guestPost("/api/public/orders/track", Map.of("orderNo", r.body().get("orderNo").asText(), "phone", GUEST_PHONE));
        assertThat(t.body().get("status").asText()).isEqualTo("PREPARING");
        assertThat(t.body().get("cliqAlias").isNull()).isTrue();
    }

    @Test
    void checkoutRefusesHiddenPiecesChangedPricesShortStockAndUnknownGovernorates() throws Exception {
        long v = product("بلوزة", "6", "15", "أبيض", "M", 2);

        db.update("UPDATE products SET status = 'HIDDEN' WHERE id = ?", productId(v));
        Res hidden = guestPost("/api/public/orders", checkout(GUEST_PHONE, "COD", v, 1));
        assertThat(hidden.status()).isEqualTo(409);
        assertThat(hidden.error()).contains("لم تعد متوفرة");
        db.update("UPDATE products SET status = 'ACTIVE' WHERE id = ?", productId(v));

        var changed = new java.util.HashMap<>(checkout(GUEST_PHONE, "COD", v, 1));
        changed.put("expectedItemsTotal", "12.00");
        Res price = guestPost("/api/public/orders", changed);
        assertThat(price.status()).isEqualTo(409);
        assertThat(price.error()).contains("تغيّر سعر");

        Res tooMany = guestPost("/api/public/orders", checkout(GUEST_PHONE, "COD", v, 3));
        assertThat(tooMany.status()).isEqualTo(409);
        assertThat(tooMany.error()).contains("المتوفر 2");

        var gov = new java.util.HashMap<>(checkout(GUEST_PHONE, "COD", v, 1));
        gov.put("governorate", "دمشق");
        assertThat(guestPost("/api/public/orders", gov).status()).isEqualTo(400);

        assertThat(guestPost("/api/public/orders", checkout("12345", "COD", v, 1)).status()).isEqualTo(400);
        assertThat(stock(v)).isEqualTo(2);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM orders", Integer.class)).isZero();
    }

    @Test
    void onePhoneCanHaveOnlyAFewWebsiteOrdersOpen() throws Exception {
        long v = product("بلوزة", "6", "15", "أبيض", "M", 20);
        assertThat(placeOrder(GUEST_PHONE, v, 1, null).status()).isEqualTo(200);
        assertThat(placeOrder("0781112233", v, 1, null).status()).isEqualTo(200);

        Res third = placeOrder("+962781112233", v, 1, null);   // same number, written differently
        assertThat(third.status()).isEqualTo(409);
        assertThat(third.error()).contains("لديك طلبان قيد التنفيذ");

        // orders entered by staff for the same phone are neither counted nor limited
        Res staff = adminPost("/api/admin/orders", Map.of("customerName", "ليلى", "phone", GUEST_PHONE,
            "governorate", "إربد", "address", "شارع", "paymentMethod", "COD", "items", List.of(Map.of("variantId", v, "qty", 1))));
        assertThat(staff.status()).isEqualTo(200);

        // once one parcel is delivered there is room again
        long first = db.queryForObject("SELECT id FROM orders WHERE source = 'WEBSITE' ORDER BY id LIMIT 1", Long.class);
        status(first, "SHIPPED");
        status(first, "DELIVERED");
        assertThat(placeOrder(GUEST_PHONE, v, 1, null).status()).isEqualTo(200);

        // the admin can lift the limit
        adminPut("/api/admin/settings", Map.of("deliveryFee", "0", "maxOpenOrders", 0));
        assertThat(adminGet("/api/admin/settings").body().get("maxOpenOrders").asInt()).isZero();
        assertThat(placeOrder(GUEST_PHONE, v, 1, null).status()).isEqualTo(200);
    }

    // ------------------------------------------------------------------ tracking

    @Test
    void trackingNeedsTheOrderNumberAndThePhoneAndHidesStaffDetails() throws Exception {
        long v = product("جاكيت", "11.11", "30", "بني", "L", 3);
        String no = placeOrder(GUEST_PHONE, v, 1, null).body().get("orderNo").asText();
        long id = db.queryForObject("SELECT id FROM orders WHERE order_no = ?", Long.class, no);
        adminPost("/api/admin/orders/" + id + "/delivery", Map.of("deliveryNotes", "مندوب أحمد", "deliveryCost", "2.22"));
        adminPost("/api/admin/orders/" + id + "/status", Map.of("status", "SHIPPED", "note", "ملاحظة داخلية"));

        Res ok = guestPost("/api/public/orders/track", Map.of("orderNo", no.toLowerCase(), "phone", "0781 112 233"));
        assertThat(ok.status()).isEqualTo(200);
        assertThat(ok.body().get("status").asText()).isEqualTo("SHIPPED");
        assertThat(ok.body().get("steps")).hasSize(2);
        assertThat(ok.body().toString()).doesNotContain("Test Admin", "ملاحظة داخلية", "مندوب أحمد", "2.22", "11.11");

        Res wrongPhone = guestPost("/api/public/orders/track", Map.of("orderNo", no, "phone", "0791234567"));
        assertThat(wrongPhone.status()).isEqualTo(404);
        Res wrongNo = guestPost("/api/public/orders/track", Map.of("orderNo", "A-000000-001", "phone", GUEST_PHONE));
        assertThat(wrongNo.status()).isEqualTo(404);
        assertThat(wrongNo.error()).isEqualTo(wrongPhone.error());
    }

    // ------------------------------------------------------------------ customer accounts

    @Test
    void customersSeeOnlyOrdersTheyPlacedWhileSignedIn() throws Exception {
        long v = product("فستان", "6", "20", "أخضر", "S", 10);
        String laila = register("ليلى", GUEST_PHONE);

        // placed as a guest before/without signing in: not attached to the account
        placeOrder(GUEST_PHONE, v, 1, null);
        // placed while signed in, even to another phone (a gift): attached
        Res mine = placeOrder("0799998877", v, 1, laila);
        String myNo = mine.body().get("orderNo").asText();
        // entered by staff for her phone: not shown either
        adminPost("/api/admin/orders", Map.of("customerName", "ليلى", "phone", GUEST_PHONE, "governorate", "إربد",
            "address", "شارع", "paymentMethod", "COD", "items", List.of(Map.of("variantId", v, "qty", 1))));

        Res list = send(get("/api/customer/orders"), null, laila);
        assertThat(list.status()).isEqualTo(200);
        assertThat(list.body()).hasSize(1);
        assertThat(list.body().get(0).get("orderNo").asText()).isEqualTo(myNo);
        assertThat(send(get("/api/customer/orders/" + myNo), null, laila).status()).isEqualTo(200);

        // another customer cannot open it
        String other = register("سارة", "0775556677");
        assertThat(send(get("/api/customer/orders/" + myNo), null, other).status()).isEqualTo(404);
        assertThat(send(get("/api/customer/orders"), null, other).body()).isEmpty();

        // and customers stay out of the staff and admin areas
        assertThat(send(get("/api/staff/orders"), null, laila).status()).isEqualTo(403);
        assertThat(send(get("/api/admin/orders"), null, laila).status()).isEqualTo(403);
        assertThat(guestGet("/api/customer/orders").status()).isEqualTo(401);
        assertThat(send(get("/api/customer/orders"), null, token(STAFF_PHONE)).status()).isEqualTo(403);
    }

    @Test
    void registrationAndProfile() throws Exception {
        String t = register("ليلى", "٠٧٨١١١٢٢٣٣");   // Arabic digits are fine
        assertThat(send(get("/api/customer/me"), null, t).body().get("phone").asText()).isEqualTo(GUEST_PHONE);
        Res renamed = send(put("/api/customer/me"), Map.of("fullName", "ليلى أحمد"), t);
        assertThat(renamed.body().get("fullName").asText()).isEqualTo("ليلى أحمد");

        // the same phone, or a staff phone, cannot register again
        Res again = guestPost("/api/public/register", Map.of("fullName", "x", "phone", GUEST_PHONE, "password", PASSWORD));
        assertThat(again.status()).isEqualTo(409);
        assertThat(guestPost("/api/public/register",
            Map.of("fullName", "x", "phone", STAFF_PHONE, "password", PASSWORD)).status()).isEqualTo(409);
        assertThat(guestPost("/api/public/register",
            Map.of("fullName", "x", "phone", "0770000000", "password", "short")).status()).isEqualTo(400);

        // the normal login works for customers
        Res login = guestPost("/api/auth/login", Map.of("phone", GUEST_PHONE, "password", PASSWORD));
        assertThat(login.status()).isEqualTo(200);
        assertThat(login.body().get("role").asText()).isEqualTo("CUSTOMER");
    }

    // ------------------------------------------------------------------ blocked phones

    @Test
    void blockedPhonesCannotOrderOrRegisterUntilUnblocked() throws Exception {
        long v = product("فستان", "6", "20", "أخضر", "S", 10);
        String t = register("ليلى", GUEST_PHONE);

        Res b = adminPost("/api/admin/blocked-phones", Map.of("phone", "+962781112233", "reason", "طلبات وهمية"));
        assertThat(b.status()).isEqualTo(200);
        assertThat(b.body().get(0).get("phone").asText()).isEqualTo(GUEST_PHONE);
        assertThat(b.body().get(0).get("blockedByName").asText()).isEqualTo("Test Admin");

        Res order = placeOrder(GUEST_PHONE, v, 1, null);
        assertThat(order.status()).isEqualTo(403);
        assertThat(order.error()).contains("واتساب");
        // her account is blocked too: the token stops working and the login says so
        assertThat(send(get("/api/customer/orders"), null, t).status()).isEqualTo(401);
        assertThat(guestPost("/api/auth/login", Map.of("phone", GUEST_PHONE, "password", PASSWORD)).status()).isEqualTo(403);
        assertThat(guestPost("/api/public/register",
            Map.of("fullName", "x", "phone", "0781112233", "password", PASSWORD)).status()).isIn(403, 409);
        // staff can still take an order for her by hand
        assertThat(adminPost("/api/admin/orders", Map.of("customerName", "ليلى", "phone", GUEST_PHONE, "governorate", "إربد",
            "address", "شارع", "paymentMethod", "COD", "items", List.of(Map.of("variantId", v, "qty", 1)))).status()).isEqualTo(200);
        // a staff phone cannot be blocked here
        assertThat(adminPost("/api/admin/blocked-phones", Map.of("phone", STAFF_PHONE)).status()).isEqualTo(400);
        // employees cannot manage the list
        assertThat(staffGet("/api/admin/blocked-phones").status()).isEqualTo(403);

        Res un = send(delete("/api/admin/blocked-phones/" + GUEST_PHONE), null, token(ADMIN_PHONE));
        assertThat(un.status()).isEqualTo(200);
        assertThat(un.body()).isEmpty();
        assertThat(placeOrder(GUEST_PHONE, v, 1, null).status()).isEqualTo(200);
        assertThat(send(get("/api/customer/orders"), null, t).status()).isEqualTo(200);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE action IN ('PHONE_BLOCKED', 'PHONE_UNBLOCKED')",
            Integer.class)).isEqualTo(2);
    }

    @Test
    void registeringABlockedPhoneIsRefused() throws Exception {
        adminPost("/api/admin/blocked-phones", Map.of("phone", "0770001122"));
        Res r = guestPost("/api/public/register", Map.of("fullName", "x", "phone", "0770001122", "password", PASSWORD));
        assertThat(r.status()).isEqualTo(403);
    }

    // ------------------------------------------------------------------ found in the QA pass, 2026-12-06

    @Test
    void editingAWebsiteOrderNeverMovesItBetweenAccounts() throws Exception {
        long v = product("فستان", "6", "20", "أخضر", "S", 10);
        String laila = register("ليلى", GUEST_PHONE);
        // a gift she sent to another number while signed in
        String gift = placeOrder("0799998877", v, 1, laila).body().get("orderNo").asText();
        // a guest typed her number
        String guest = placeOrder(GUEST_PHONE, v, 1, null).body().get("orderNo").asText();

        for (String no : List.of(gift, guest)) {
            long id = db.queryForObject("SELECT id FROM orders WHERE order_no = ?", Long.class, no);
            String phone = no.equals(gift) ? "0799998877" : GUEST_PHONE;
            Res edit = adminPut("/api/admin/orders/" + id, Map.of("customerName", "ليلى", "phone", phone, "governorate", "إربد",
                "address", "عنوان معدّل", "paymentMethod", "COD", "items", List.of(Map.of("variantId", v, "qty", 1))));
            assertThat(edit.status()).isEqualTo(200);
        }
        JsonNode mine = send(get("/api/customer/orders"), null, laila).body();
        assertThat(mine).hasSize(1);
        assertThat(mine.get(0).get("orderNo").asText()).isEqualTo(gift);
    }

    @Test
    void anEmptyEntryInTheItemsListIsAClearError() throws Exception {
        var body = new java.util.HashMap<String, Object>(checkout(GUEST_PHONE, "COD"));
        body.put("items", java.util.Arrays.asList((Object) null));
        Res r = guestPost("/api/public/orders", body);
        assertThat(r.status()).isEqualTo(400);
        assertThat(r.error()).isNotBlank();
        var staffBody = new java.util.HashMap<String, Object>(order("COD"));
        staffBody.put("items", java.util.Arrays.asList((Object) null));
        assertThat(adminPost("/api/admin/orders", staffBody).status()).isEqualTo(400);
    }

    @Test
    void governoratesTypedWithoutShaddaAreSavedWithTheListSpelling() throws Exception {
        long v = product("فستان", "6", "20", "أخضر", "S", 10);
        var body = new java.util.HashMap<String, Object>(checkout(GUEST_PHONE, "COD", v, 1));
        body.put("governorate", " عمان ");
        Res r = guestPost("/api/public/orders", body);
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("governorate").asText()).isEqualTo("عمّان");
    }
}
