package com.store.order;

import static org.assertj.core.api.Assertions.assertThat;

import com.store.IntegrationTest;
import com.store.security.AuthUser;
import com.store.user.Role;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class OrderIT extends IntegrationTest {

    @Autowired OrderService orders;

    // ------------------------------------------------------------------ creating

    @Test
    void cashOrderTakesStockAndStartsPreparing() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 3);
        Res r = adminPost("/api/admin/orders", order("COD", v, 2));
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("status").asText()).isEqualTo("PREPARING");
        assertThat(r.body().get("paymentStatus").asText()).isEqualTo("UNPAID");
        assertThat(r.body().get("orderNo").asText()).matches("A-\\d{6}-001");
        assertThat(r.body().get("itemsTotal").decimalValue()).isEqualByComparingTo("50");
        assertThat(stock(v)).isEqualTo(1);
        assertThat(variantsOutOfStepWithLog()).isZero();
    }

    @Test
    void orderNumbersCountUpWithinTheDay() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 5);
        createOrder("COD", v, 1);
        Res second = adminGet("/api/admin/orders/" + createOrder("COD", v, 1));
        assertThat(second.body().get("orderNo").asText()).endsWith("-002");
    }

    @Test
    void cliqOrderWaitsForTransferThenConfirmingMovesItToPreparing() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 3);
        long id = createOrder("CLIQ", v, 1);
        assertThat(adminGet("/api/admin/orders/" + id).body().get("status").asText()).isEqualTo("PENDING_PAYMENT");
        assertThat(status(id, "SHIPPED").status()).isEqualTo(409);

        Res paid = adminPost("/api/admin/orders/" + id + "/payment",
            Map.of("paymentStatus", "PAID", "proofUrl", "https://example.com/transfer.png"));
        assertThat(paid.body().get("status").asText()).isEqualTo("PREPARING");
        assertThat(paid.body().get("paymentStatus").asText()).isEqualTo("PAID");
    }

    @Test
    void paymentStatusMustFitThePaymentMethod() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 3);
        long cod = createOrder("COD", v, 1);
        long cliq = createOrder("CLIQ", v, 1);
        assertThat(adminPost("/api/admin/orders/" + cod + "/payment", Map.of("paymentStatus", "AWAITING_TRANSFER")).status())
            .isEqualTo(400);
        assertThat(adminPost("/api/admin/orders/" + cliq + "/payment", Map.of("paymentStatus", "UNPAID")).status())
            .isEqualTo(400);
        assertThat(adminPost("/api/admin/orders/" + cliq + "/payment",
            Map.of("paymentStatus", "PAID", "proofUrl", "javascript:x")).status()).isEqualTo(400);
    }

    @Test
    void overselling_refusesTheWholeOrderAndNamesEveryShortPiece() throws Exception {
        long a = product("جاكيت", "10", "25", "أسود", "M", 1);
        long b = product("فستان", "10", "30", "أحمر", "S", 0);
        long c = product("بلوزة", "5", "15", "أبيض", "L", 5);
        Res r = adminPost("/api/admin/orders", order("COD", a, 2, b, 1, c, 1));
        assertThat(r.status()).isEqualTo(409);
        assertThat(r.error()).contains("جاكيت").contains("فستان").doesNotContain("بلوزة");
        assertThat(stock(c)).isEqualTo(5);   // nothing was taken
        assertThat(db.queryForObject("SELECT COUNT(*) FROM orders", Integer.class)).isZero();
    }

    @Test
    void sameVariantTwiceInOneOrderIsCountedTogether() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 1);
        assertThat(adminPost("/api/admin/orders", order("COD", v, 1, v, 1)).status()).isEqualTo(409);
    }

    @Test
    void orderInputIsValidated() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 5);
        var badPhone = new java.util.HashMap<>(order("COD", v, 1));
        badPhone.put("phone", "12345");
        assertThat(adminPost("/api/admin/orders", badPhone).error()).contains("07XXXXXXXX");

        var arabicPhone = new java.util.HashMap<>(order("COD", v, 1));
        arabicPhone.put("phone", "٠٧٩١١١١١١١");
        assertThat(adminPost("/api/admin/orders", arabicPhone).body().get("phone").asText()).isEqualTo("0791111111");

        assertThat(adminPost("/api/admin/orders", order("COD", v, 0)).error()).contains("الكمية");
        assertThat(adminPost("/api/admin/orders", order("COD", v, 100)).status()).isEqualTo(400);
        assertThat(adminPost("/api/admin/orders", order("COD", 99999L, 1)).status()).isEqualTo(400);
        assertThat(adminPost("/api/admin/orders", order("COD")).error()).contains("القطع");

        var fee = new java.util.HashMap<>(order("COD", v, 1));
        fee.put("deliveryFee", "2.555");
        assertThat(adminPost("/api/admin/orders", fee).status()).isEqualTo(400);
    }

    @Test
    void lastPieceCanOnlyBeSoldOnceUnderConcurrency() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 2);
        token(ADMIN_PHONE);   // log in once before the race
        ExecutorService pool = Executors.newFixedThreadPool(6);
        CountDownLatch go = new CountDownLatch(1);
        List<Future<Integer>> results = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            results.add(pool.submit(() -> { go.await(); return adminPost("/api/admin/orders", order("COD", v, 1)).status(); }));
        }
        go.countDown();
        List<Integer> codes = new ArrayList<>();
        for (var f : results) codes.add(f.get());
        pool.shutdown();
        assertThat(Collections.frequency(codes, 200)).isEqualTo(2);
        assertThat(Collections.frequency(codes, 409)).isEqualTo(4);
        assertThat(stock(v)).isZero();
        assertThat(variantsOutOfStepWithLog()).isZero();
    }

    // ------------------------------------------------------------------ editing

    @Test
    void editMovesOnlyTheDifferenceInStock() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 5);
        long id = createOrder("COD", v, 2);
        assertThat(adminPut("/api/admin/orders/" + id, order("COD", v, 4)).status()).isEqualTo(200);
        assertThat(stock(v)).isEqualTo(1);
        assertThat(adminPut("/api/admin/orders/" + id, order("COD", v, 1)).status()).isEqualTo(200);
        assertThat(stock(v)).isEqualTo(4);
        assertThat(adminPut("/api/admin/orders/" + id, order("COD", v, 6)).status()).isEqualTo(409);
        assertThat(stock(v)).isEqualTo(4);
        assertThat(variantsOutOfStepWithLog()).isZero();
    }

    @Test
    void piecesKeepThePriceTheyWereSoldAt() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 5);
        long id = createOrder("COD", v, 1);
        adminPut("/api/admin/products/" + productId(v), Map.of("categoryId", 1, "name", "جاكيت",
            "wholesalePrice", "12", "salePrice", "40", "status", "ACTIVE"));
        Res o = adminGet("/api/admin/orders/" + id);
        assertThat(o.body().get("items").get(0).get("unitSalePrice").decimalValue()).isEqualByComparingTo("25");
        assertThat(db.queryForObject("SELECT unit_wholesale_price FROM order_items", java.math.BigDecimal.class))
            .isEqualByComparingTo("10");
    }

    @Test
    void itemsAreLockedOnceShipped() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 5);
        long id = createOrder("COD", v, 1);
        status(id, "SHIPPED");
        Res r = adminPut("/api/admin/orders/" + id, order("COD", v, 2));
        assertThat(r.status()).isEqualTo(409);
        // delivery notes and courier cost can still change
        assertThat(adminPost("/api/admin/orders/" + id + "/delivery",
            Map.of("deliveryNotes", "مع المندوب", "deliveryCost", "2.50")).status()).isEqualTo(200);
        assertThat(adminPost("/api/admin/orders/" + id + "/delivery", Map.of("deliveryCost", "-1")).status()).isEqualTo(400);
        assertThat(adminPost("/api/admin/orders/" + id + "/delivery", Map.of("deliveryCost", "1.234")).status()).isEqualTo(400);
    }

    @Test
    void deletedModelCanStayOnAnOrderButCannotBeIncreasedOrReordered() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 5);
        long id = createOrder("COD", v, 2);
        adminDelete("/api/admin/products/" + productId(v));

        assertThat(adminPut("/api/admin/orders/" + id, order("COD", v, 3)).error()).contains("محذوف");
        assertThat(adminPut("/api/admin/orders/" + id, order("COD", v, 2)).status()).isEqualTo(200);
        assertThat(adminPut("/api/admin/orders/" + id, order("COD", v, 1)).status()).isEqualTo(200);
        assertThat(adminPost("/api/admin/orders", order("COD", v, 1)).error()).contains("محذوف");
    }

    // ------------------------------------------------------------------ statuses

    @Test
    void statusMovesFollowTheAgreedFlow() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 5);
        long id = createOrder("COD", v, 1);
        assertThat(status(id, "DELIVERED").status()).isEqualTo(409);   // must ship first
        assertThat(status(id, "SHIPPED").status()).isEqualTo(200);
        assertThat(status(id, "CANCELLED").status()).isEqualTo(409);   // too late to cancel
        assertThat(status(id, "DELIVERED").status()).isEqualTo(200);
        Res last = status(id, "RETURNED");
        assertThat(last.body().get("nextStatuses")).isEmpty();
        assertThat(last.body().get("history")).hasSize(4);
    }

    @Test
    void cancelReturnAndRefuseEachPutPiecesBackOnce() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 10);

        long cancelled = createOrder("COD", v, 2);
        status(cancelled, "CANCELLED");
        status(cancelled, "CANCELLED");                // repeating is harmless

        long returned = createOrder("COD", v, 3);
        status(returned, "SHIPPED"); status(returned, "DELIVERED"); status(returned, "RETURNED");

        long refused = createOrder("COD", v, 1);
        status(refused, "SHIPPED"); status(refused, "REFUSED");

        assertThat(stock(v)).isEqualTo(10);
        assertThat(db.queryForList("SELECT reason FROM stock_movements WHERE delta > 0 AND order_id IS NOT NULL", String.class))
            .containsExactlyInAnyOrder("ORDER_CANCELLED", "RETURNED", "REFUSED");
        assertThat(variantsOutOfStepWithLog()).isZero();
    }

    // ------------------------------------------------------------------ deleting & approvals

    @Test
    void adminDeleteIsSoftAndReturnsPiecesOnlyIfStillOut() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 5);
        long active = createOrder("COD", v, 2);
        long cancelled = createOrder("COD", v, 1);
        status(cancelled, "CANCELLED");

        assertThat(adminPost("/api/admin/orders/" + active + "/delete", Map.of("reason", "تجربة")).status()).isEqualTo(200);
        assertThat(adminPost("/api/admin/orders/" + cancelled + "/delete", null).status()).isEqualTo(200);
        assertThat(stock(v)).isEqualTo(5);   // the cancelled order's piece is not returned twice
        assertThat(adminGet("/api/admin/orders/" + active).status()).isEqualTo(404);
        assertThat(adminGet("/api/admin/orders").body().get("total").asInt()).isZero();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM orders WHERE deleted_at IS NOT NULL", Integer.class)).isEqualTo(2);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE action = 'ORDER_DELETED'", Integer.class)).isEqualTo(2);
    }

    @Test
    void employeeDeleteBecomesARequestThatTheAdminDecides() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 5);
        long keep = createOrder("COD", v, 1);
        long drop = createOrder("COD", v, 1);
        AuthUser staff = new AuthUser(staffId, Role.EMPLOYEE);

        assertThat(orders.delete(keep, "زبونة ألغت", staff)).isFalse();
        assertThat(orders.delete(drop, "مكرر", staff)).isFalse();
        assertThat(adminGet("/api/admin/orders?deletePending=true").body().get("total").asInt()).isEqualTo(2);

        Res pending = adminGet("/api/admin/approvals?status=PENDING");
        assertThat(pending.body()).hasSize(2);
        long keepReq = 0, dropReq = 0;
        for (var a : pending.body()) {
            if (a.get("orderId").asLong() == keep) keepReq = a.get("id").asLong(); else dropReq = a.get("id").asLong();
        }

        assertThat(adminPost("/api/admin/approvals/" + keepReq + "/decision", Map.of("approve", false, "note", "لا")).status())
            .isEqualTo(200);
        assertThat(adminPost("/api/admin/approvals/" + dropReq + "/decision", Map.of("approve", true)).status()).isEqualTo(200);
        assertThat(adminPost("/api/admin/approvals/" + dropReq + "/decision", Map.of("approve", false)).status()).isEqualTo(409);

        assertThat(adminGet("/api/admin/orders/" + keep).status()).isEqualTo(200);
        assertThat(adminGet("/api/admin/orders/" + drop).status()).isEqualTo(404);
        assertThat(stock(v)).isEqualTo(4);
    }

    @Test
    void employeeNeedsAReasonAndCannotAskTwice() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 5);
        long id = createOrder("COD", v, 1);
        AuthUser staff = new AuthUser(staffId, Role.EMPLOYEE);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> orders.delete(id, " ", staff))
            .hasMessageContaining("سبب");
        orders.delete(id, "سبب", staff);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> orders.delete(id, "مرة ثانية", staff))
            .hasMessageContaining("بانتظار");
    }

    // ------------------------------------------------------------------ list & search

    @Test
    void listFiltersAndSearch() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 10);
        long a = createOrder("COD", v, 1);
        createOrder("CLIQ", v, 1);
        status(a, "SHIPPED");

        assertThat(adminGet("/api/admin/orders?status=SHIPPED").body().get("total").asInt()).isEqualTo(1);
        assertThat(adminGet("/api/admin/orders?paymentStatus=AWAITING_TRANSFER").body().get("total").asInt()).isEqualTo(1);
        assertThat(adminGet("/api/admin/orders?q=0791234").body().get("total").asInt()).isEqualTo(2);
        assertThat(adminGet("/api/admin/orders?q=" + "٠٧٩١٢٣٤").body().get("total").asInt()).isEqualTo(2);
        assertThat(adminGet("/api/admin/orders?q=%25").body().get("total").asInt()).isZero();
        assertThat(adminGet("/api/admin/orders?q=A-").body().get("total").asInt()).isEqualTo(2);
        assertThat(adminGet("/api/admin/orders?from=2020-01-01&to=2020-01-02").body().get("total").asInt()).isZero();
        assertThat(adminGet("/api/admin/orders?from=bad").status()).isEqualTo(400);
        assertThat(adminGet("/api/admin/orders/999").error()).isEqualTo("الطلب غير موجود");
    }
}
