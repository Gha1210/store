package com.store.ads;

import static org.assertj.core.api.Assertions.assertThat;

import com.store.IntegrationTest;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class CampaignIT extends IntegrationTest {

    private Map<String, Object> body(Object... overrides) {
        var m = new HashMap<String, Object>(Map.of("platform", "INSTAGRAM", "name", "تخفيضات الشتاء",
            "startDate", "2026-03-01", "endDate", "2026-03-10", "cost", "120.50", "messagesCount", 40));
        for (int i = 0; i < overrides.length; i += 2) m.put((String) overrides[i], overrides[i + 1]);
        return m;
    }

    @Test
    void createListUpdate() throws Exception {
        Res c = adminPost("/api/admin/campaigns", body());
        assertThat(c.status()).isEqualTo(200);
        long id = c.body().get("id").asLong();
        assertThat(c.body().get("orders").asInt()).isZero();
        assertThat(c.body().get("costPerOrder").isNull()).isTrue();

        assertThat(c.body().get("budgetType").asText()).isEqualTo("TOTAL");
        assertThat(c.body().get("totalCost").decimalValue()).isEqualByComparingTo("120.50");
        assertThat(c.body().get("days").asInt()).isEqualTo(10);

        Res u = adminPut("/api/admin/campaigns/" + id, body("cost", "200"));
        assertThat(u.body().get("totalCost").decimalValue()).isEqualByComparingTo("200");
        assertThat(adminGet("/api/admin/campaigns").body()).hasSize(1);
        // the order form offers it
        assertThat(adminGet("/api/admin/orders/meta").body().get("campaigns").get(0).get("id").asLong()).isEqualTo(id);
    }

    @Test
    void validation() throws Exception {
        assertThat(adminPost("/api/admin/campaigns", body("platform", "TIKTOK")).status()).isEqualTo(400);
        assertThat(adminPost("/api/admin/campaigns", body("endDate", "2026-02-01")).error()).contains("قبل بدايتها");
        assertThat(adminPost("/api/admin/campaigns", body("cost", "-5")).status()).isEqualTo(400);
        assertThat(adminPost("/api/admin/campaigns", body("cost", "1.234")).status()).isEqualTo(400);
        assertThat(adminPost("/api/admin/campaigns", body("name", "")).error()).contains("مطلوب");
        // a whole-campaign budget needs an end date (like Meta's lifetime budget); a daily one needs its amount
        assertThat(adminPost("/api/admin/campaigns", body("endDate", null)).error()).contains("تاريخ نهاية");
        assertThat(adminPost("/api/admin/campaigns", body("budgetType", "DAILY")).error()).contains("اليومية");
        assertThat(adminPost("/api/admin/campaigns", body("budgetType", "WEEKLY")).status()).isEqualTo(400);
    }

    @Test
    void dailyBudget() throws Exception {
        // closed: 10 days x 4.5 = 45
        Res closed = adminPost("/api/admin/campaigns", body("budgetType", "DAILY", "dailyBudget", "4.5", "cost", null));
        assertThat(closed.status()).isEqualTo(200);
        assertThat(closed.body().get("dailyBudget").decimalValue()).isEqualByComparingTo("4.5");
        assertThat(closed.body().get("totalCost").decimalValue()).isEqualByComparingTo("45");
        assertThat(closed.body().get("spentToDate").decimalValue()).isEqualByComparingTo("45");   // in the past

        // open-ended, started 2 days ago: 3 days so far, no total yet
        var today = java.time.LocalDate.now(java.time.ZoneId.of("Asia/Amman"));
        Res open = adminPost("/api/admin/campaigns", body("budgetType", "DAILY", "dailyBudget", "5", "cost", null,
            "startDate", today.minusDays(2).toString(), "endDate", null));
        assertThat(open.status()).isEqualTo(200);
        assertThat(open.body().get("totalCost").isNull()).isTrue();
        assertThat(open.body().get("spentToDate").decimalValue()).isEqualByComparingTo("15");

        // a future end date: only the days so far are spent
        Res future = adminPost("/api/admin/campaigns", body("budgetType", "DAILY", "dailyBudget", "2", "cost", null,
            "startDate", today.toString(), "endDate", today.plusDays(6).toString()));
        assertThat(future.body().get("totalCost").decimalValue()).isEqualByComparingTo("14");
        assertThat(future.body().get("spentToDate").decimalValue()).isEqualByComparingTo("2");
    }

    @Test
    void statsCountOrdersAndCostPerOrder() throws Exception {
        long id = adminPost("/api/admin/campaigns", body("cost", "100")).body().get("id").asLong();
        long v = product("جاكيت", "10", "25", "أسود", "M", 10);
        for (int i = 0; i < 4; i++) {
            var o = new HashMap<>(order("COD", v, 1));
            o.put("adCampaignId", id);
            long oid = adminPost("/api/admin/orders", o).body().get("id").asLong();
            if (i == 0) { status(oid, "SHIPPED"); status(oid, "DELIVERED"); }
        }
        Res c = adminGet("/api/admin/campaigns/" + id);
        assertThat(c.body().get("orders").asInt()).isEqualTo(4);
        assertThat(c.body().get("delivered").asInt()).isEqualTo(1);
        assertThat(c.body().get("deliveredMargin").decimalValue()).isEqualByComparingTo("15");
        assertThat(c.body().get("costPerOrder").decimalValue()).isEqualByComparingTo("25");
    }

    @Test
    void campaignWithOrdersCannotBeDeleted() throws Exception {
        long used = adminPost("/api/admin/campaigns", body()).body().get("id").asLong();
        long unused = adminPost("/api/admin/campaigns", body("name", "تجربة")).body().get("id").asLong();
        long v = product("جاكيت", "10", "25", "أسود", "M", 10);
        var o = new HashMap<>(order("COD", v, 1));
        o.put("adCampaignId", used);
        adminPost("/api/admin/orders", o);

        assertThat(adminPost("/api/admin/campaigns/" + used + "/delete", null).status()).isEqualTo(409);
        assertThat(adminPost("/api/admin/campaigns/" + unused + "/delete", null).status()).isEqualTo(200);
        assertThat(adminGet("/api/admin/campaigns").body()).hasSize(1);
    }

    @Test
    void adminOnly() throws Exception {
        assertThat(staffGet("/api/admin/campaigns").status()).isEqualTo(403);
    }
}
