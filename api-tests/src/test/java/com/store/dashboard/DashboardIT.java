package com.store.dashboard;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.store.IntegrationTest;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Profit counts on the day an order reached its final state (Amman time); ad cost is spread over campaign days.
 * Event times are pinned in the status history so every number below can be worked out by hand.
 */
class DashboardIT extends IntegrationTest {

    long jacket;   // sale 25, wholesale 10  -> margin 15 a piece

    @BeforeEach
    void data() throws Exception {
        db.update("UPDATE app_settings SET value = '3.00' WHERE `key` = 'delivery_fee'");
        jacket = product("جاكيت", "10", "25", "أسود", "M", 50);
    }

    /** Moves the moment an order reached `status` to the given Amman local time. */
    private void reachedAt(long orderId, String status, String ammanDateTime) {
        db.update("""
            UPDATE order_status_history SET changed_at = CONVERT_TZ(CAST(? AS DATETIME), '+03:00', '+00:00')
            WHERE order_id = ? AND to_status = ?
            """, ammanDateTime, orderId, status);
    }

    private void courierCost(long orderId, String cost) throws Exception {
        adminPost("/api/admin/orders/" + orderId + "/delivery", Map.of("deliveryCost", cost));
    }

    private long delivered(int qty, String when) throws Exception {
        long id = createOrder("COD", jacket, qty);
        status(id, "SHIPPED");
        status(id, "DELIVERED");
        reachedAt(id, "DELIVERED", when);
        return id;
    }

    private JsonNode profit(String from, String to) throws Exception {
        Res r = adminGet("/api/admin/dashboard?from=" + from + "&to=" + to);
        assertThat(r.status()).isEqualTo(200);
        return r.body();
    }

    private void campaign(String start, String end, String cost) {
        db.update("INSERT INTO ad_campaigns (platform, name, start_date, end_date, cost) VALUES ('FACEBOOK', 'حملة', ?, ?, ?)",
            LocalDate.parse(start), end == null ? null : LocalDate.parse(end), new java.math.BigDecimal(cost));
    }

    @Test
    void netProfitFollowsTheAgreedFormula() throws Exception {
        long a = delivered(2, "2026-03-10 12:00");          // margin 30, sales 50, fee 3
        courierCost(a, "2.00");

        long b = createOrder("COD", jacket, 1);              // delivered 03-05, returned 03-12
        status(b, "SHIPPED"); status(b, "DELIVERED"); status(b, "RETURNED");
        reachedAt(b, "DELIVERED", "2026-03-05 12:00");
        reachedAt(b, "RETURNED", "2026-03-12 12:00");
        courierCost(b, "2.50");

        long c = createOrder("COD", jacket, 1);              // refused 03-20, no courier cost yet
        status(c, "SHIPPED"); status(c, "REFUSED");
        reachedAt(c, "REFUSED", "2026-03-20 12:00");

        long cancelled = createOrder("COD", jacket, 4);      // never counts
        status(cancelled, "CANCELLED");

        campaign("2026-03-01", "2026-03-10", "100");         // 10 a day

        JsonNode whole = profit("2026-03-01", "2026-03-31").get("profit");
        assertThat(whole.get("sales").decimalValue()).isEqualByComparingTo("50");
        assertThat(whole.get("itemsMargin").decimalValue()).isEqualByComparingTo("30");
        assertThat(whole.get("deliveryFees").decimalValue()).isEqualByComparingTo("9");     // a + b + c
        assertThat(whole.get("deliveryCosts").decimalValue()).isEqualByComparingTo("4.5");
        assertThat(whole.get("adCost").decimalValue()).isEqualByComparingTo("100");
        assertThat(whole.get("netProfit").decimalValue()).isEqualByComparingTo("-65.5");  // 30 + 9 - 4.5 - 100
        assertThat(whole.get("delivered").asInt()).isEqualTo(1);
        assertThat(whole.get("returned").asInt()).isEqualTo(1);
        assertThat(whole.get("refused").asInt()).isEqualTo(1);
        assertThat(whole.get("missingDeliveryCost").asInt()).isEqualTo(1);
        assertThat(whole.get("piecesSold").asInt()).isEqualTo(2);
    }

    @Test
    void aReturnMovesTheOrderToTheReturnDayWithOnlyItsFee() throws Exception {
        long b = createOrder("COD", jacket, 1);
        status(b, "SHIPPED"); status(b, "DELIVERED"); status(b, "RETURNED");
        reachedAt(b, "DELIVERED", "2026-03-05 12:00");
        reachedAt(b, "RETURNED", "2026-03-12 12:00");
        courierCost(b, "2.50");

        JsonNode deliveredDay = profit("2026-03-05", "2026-03-05").get("profit");
        assertThat(deliveredDay.get("delivered").asInt()).isZero();
        assertThat(deliveredDay.get("netProfit").decimalValue()).isEqualByComparingTo("0");

        JsonNode returnDay = profit("2026-03-12", "2026-03-12").get("profit");
        assertThat(returnDay.get("returned").asInt()).isEqualTo(1);
        assertThat(returnDay.get("itemsMargin").decimalValue()).isEqualByComparingTo("0");
        assertThat(returnDay.get("netProfit").decimalValue()).isEqualByComparingTo("0.5");  // fee 3 - courier 2.5
    }

    @Test
    void daysFollowAmmanMidnightNotUtc() throws Exception {
        delivered(1, "2026-03-10 23:30");   // 20:30 UTC on the 10th
        delivered(2, "2026-03-11 00:30");   // 21:30 UTC on the 10th, but the 11th in Amman

        assertThat(profit("2026-03-10", "2026-03-10").get("profit").get("piecesSold").asInt()).isEqualTo(1);
        assertThat(profit("2026-03-11", "2026-03-11").get("profit").get("piecesSold").asInt()).isEqualTo(2);
    }

    @Test
    void campaignCostIsSpreadOverItsDays() throws Exception {
        campaign("2026-03-01", "2026-03-10", "100");    // 10 a day
        campaign("2026-03-09", "2026-03-09", "7.77");   // one day
        assertThat(profit("2026-03-09", "2026-03-15").get("profit").get("adCost").decimalValue())
            .isEqualByComparingTo("27.77");             // 2 days x 10 + 7.77
        assertThat(profit("2026-02-01", "2026-02-28").get("profit").get("adCost").decimalValue())
            .isEqualByComparingTo("0");
        assertThat(profit("2026-03-05", "2026-03-05").get("profit").get("activeCampaigns").asInt()).isEqualTo(1);
    }

    @Test
    void openCampaignRunsUntilToday() throws Exception {
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Amman"));
        campaign(today.minusDays(3).toString(), null, "40");   // 4 days so far -> 10 a day
        assertThat(profit(today.minusDays(1).toString(), today.toString()).get("profit").get("adCost").decimalValue())
            .isEqualByComparingTo("20");
    }

    @Test
    void topModelsAndCountsAndLowStock() throws Exception {
        long dress = product("فستان", "20", "45", "أحمر", "S", 1);
        delivered(3, "2026-03-10 12:00");
        long d = createOrder("COD", dress, 1);
        status(d, "SHIPPED"); status(d, "DELIVERED");
        reachedAt(d, "DELIVERED", "2026-03-10 13:00");

        JsonNode body = profit("2026-03-10", "2026-03-10");
        assertThat(body.get("topModels").get(0).get("name").asText()).isEqualTo("جاكيت");
        assertThat(body.get("topModels").get(0).get("qty").asInt()).isEqualTo(3);
        assertThat(body.get("topModels").get(1).get("margin").decimalValue()).isEqualByComparingTo("25");
        assertThat(body.get("lowStockTotal").asInt()).isEqualTo(1);   // the dress sold out
        assertThat(body.get("lowStock").get(0).get("productName").asText()).isEqualTo("فستان");
    }

    @Test
    void pipelineShowsWhatNeedsActionNow() throws Exception {
        createOrder("CLIQ", jacket, 1);
        createOrder("COD", jacket, 1);
        long shipped = createOrder("COD", jacket, 1);
        status(shipped, "SHIPPED");
        JsonNode p = adminGet("/api/admin/dashboard").body().get("pipeline");
        assertThat(p.get("pendingPayment").asInt()).isEqualTo(1);
        assertThat(p.get("preparing").asInt()).isEqualTo(1);
        assertThat(p.get("shipped").asInt()).isEqualTo(1);
        assertThat(adminGet("/api/admin/dashboard").body().get("orders").get("created").asInt()).isEqualTo(3);
    }

    @Test
    void rangeIsValidatedAndAdminOnly() throws Exception {
        assertThat(adminGet("/api/admin/dashboard?from=2026-03-10&to=2026-03-01").status()).isEqualTo(400);
        assertThat(adminGet("/api/admin/dashboard?from=2020-01-01&to=2026-03-01").status()).isEqualTo(400);
        assertThat(staffGet("/api/admin/dashboard").status()).isEqualTo(403);
        Res today = adminGet("/api/admin/dashboard");
        assertThat(today.body().get("from").asText()).isEqualTo(LocalDate.now(ZoneId.of("Asia/Amman")).toString());
    }
}
