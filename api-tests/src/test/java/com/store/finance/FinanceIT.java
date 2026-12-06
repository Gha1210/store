package com.store.finance;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.store.IntegrationTest;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The cash box: purchases, settled orders, ads day by day, salaries, expenses and manual entries. */
class FinanceIT extends IntegrationTest {

    private final LocalDate today = LocalDate.now(ZoneId.of("Asia/Amman"));

    private JsonNode summary() throws Exception {
        return adminGet("/api/admin/finance/summary?from=" + today.minusDays(30) + "&to=" + today).body();
    }

    private java.math.BigDecimal balance() throws Exception {
        return summary().get("balance").decimalValue();
    }

    private Res entry(String kind, String amount, Object... more) throws Exception {
        var m = new HashMap<String, Object>(Map.of("kind", kind, "amount", amount, "date", today.toString()));
        for (int i = 0; i < more.length; i += 2) m.put((String) more[i], more[i + 1]);
        return adminPost("/api/admin/finance/entries", m);
    }

    @Test
    void addingStockIsAPurchaseFromTheBox() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 5);                       // first stock: 5 x 10
        assertThat(balance()).isEqualByComparingTo("-50");

        adminPost("/api/admin/variants/" + v + "/stock", Map.of("delta", 3, "reason", "RESTOCK"));   // 3 x 10
        adminPost("/api/admin/variants/" + v + "/stock", Map.of("delta", 2, "reason", "RESTOCK", "chargeCash", false));
        adminPost("/api/admin/variants/" + v + "/stock", Map.of("delta", -1, "reason", "MANUAL_ADJUST", "note", "تالفة"));
        assertThat(balance()).isEqualByComparingTo("-80");

        JsonNode purchases = adminGet("/api/admin/finance/entries?kind=PURCHASE").body();
        assertThat(purchases).hasSize(2);
        assertThat(purchases.get(0).get("qty").asInt()).isEqualTo(3);
        assertThat(purchases.get(0).get("unitCost").decimalValue()).isEqualByComparingTo("10");
        assertThat(purchases.get(0).get("productName").asText()).isEqualTo("جاكيت");
        assertThat(summary().get("period").get("purchases").decimalValue()).isEqualByComparingTo("80");

        // deleting a purchase gives the money back; it cannot be edited
        long id = purchases.get(0).get("id").asLong();
        assertThat(adminPut("/api/admin/finance/entries/" + id, Map.of("amount", "1", "date", today.toString())).status())
            .isEqualTo(400);
        adminPost("/api/admin/finance/entries/" + id + "/delete", null);
        assertThat(balance()).isEqualByComparingTo("-50");
    }

    @Test
    void manualEntries() throws Exception {
        assertThat(entry("OPENING", "1000").status()).isEqualTo(200);
        assertThat(entry("OPENING", "5").status()).isEqualTo(409);                  // one opening balance
        entry("DEPOSIT", "200");
        entry("WITHDRAWAL", "50.25");
        assertThat(entry("EXPENSE", "30").error()).contains("نوع المصروف");
        entry("EXPENSE", "30", "category", "تغليف", "note", "أكياس");
        entry("EXPENSE", "70", "category", "إيجار");
        assertThat(balance()).isEqualByComparingTo("1049.75");

        JsonNode s = summary();
        assertThat(s.get("period").get("totalIn").decimalValue()).isEqualByComparingTo("1200");
        assertThat(s.get("period").get("expenses").decimalValue()).isEqualByComparingTo("100");
        assertThat(s.get("expensesByCategory").get(0).get("category").asText()).isEqualTo("إيجار");

        // validation
        assertThat(entry("DEPOSIT", "0").status()).isEqualTo(400);
        assertThat(entry("DEPOSIT", "1.234").status()).isEqualTo(400);
        assertThat(entry("SALARY", "10").status()).isEqualTo(400);                  // salaries have their own endpoint
        assertThat(entry("DEPOSIT", "5", "date", today.plusDays(1).toString()).error()).contains("المستقبل");

        // edit an expense
        long id = adminGet("/api/admin/finance/entries?kind=EXPENSE").body().get(0).get("id").asLong();
        Res u = adminPut("/api/admin/finance/entries/" + id,
            Map.of("amount", "80", "date", today.toString(), "category", "إيجار"));
        assertThat(u.body().get("amount").decimalValue()).isEqualByComparingTo("80");
        assertThat(balance()).isEqualByComparingTo("1039.75");
    }

    @Test
    void settledOrdersBringCashIn() throws Exception {
        db.update("UPDATE app_settings SET value = '3.00' WHERE `key` = 'delivery_fee'");
        long v = product("فستان", "0", "25", "أحمر", "S", 10);                       // zero wholesale: no purchase
        long delivered = createOrder("COD", v, 2);                                    // 50 + 3
        long returned = createOrder("COD", v, 1);                                     // fee only
        long open = createOrder("COD", v, 1);                                         // nothing yet
        for (long id : new long[] { delivered, returned }) status(id, "SHIPPED");
        status(delivered, "DELIVERED");
        status(returned, "RETURNED");
        db.update("UPDATE orders SET delivery_cost = 2 WHERE id IN (?, ?)", delivered, returned);
        assertThat(open).isPositive();

        assertThat(balance()).isEqualByComparingTo("52");                             // (53 - 2) + (3 - 2)
        JsonNode p = summary().get("period");
        assertThat(p.get("ordersIn").decimalValue()).isEqualByComparingTo("52");
        assertThat(p.get("settledOrders").asInt()).isEqualTo(2);

        JsonNode lines = adminGet("/api/admin/finance/movements?from=" + today + "&to=" + today).body();
        assertThat(lines).hasSize(2);
        assertThat(lines.get(0).get("type").asText()).isEqualTo("ORDER");
    }

    @Test
    void adsComeOutDayByDay() throws Exception {
        adminPost("/api/admin/campaigns", Map.of("platform", "FACEBOOK", "name", "حملة", "budgetType", "DAILY",
            "dailyBudget", "5", "startDate", today.minusDays(2).toString()));
        assertThat(balance()).isEqualByComparingTo("-15");
        JsonNode lines = adminGet("/api/admin/finance/movements?from=" + today + "&to=" + today).body();
        assertThat(lines).hasSize(1);
        assertThat(lines.get(0).get("amount").decimalValue()).isEqualByComparingTo("-5");

        JsonNode dash = adminGet("/api/admin/dashboard?from=" + today.minusDays(2) + "&to=" + today).body();
        assertThat(dash.get("profit").get("adCost").decimalValue()).isEqualByComparingTo("15");
        assertThat(dash.get("cashBalance").decimalValue()).isEqualByComparingTo("-15");
    }

    @Test
    void salaries() throws Exception {
        Res e = adminPost("/api/admin/employees", Map.of("fullName", "سارة", "phone", "0791111111",
            "password", "password-123", "salary", "350"));
        assertThat(e.body().get("salary").decimalValue()).isEqualByComparingTo("350");
        long id = e.body().get("id").asLong();
        assertThat(adminPost("/api/admin/employees", Map.of("fullName", "x", "phone", "0791111112",
            "password", "password-123", "salary", "-1")).status()).isEqualTo(400);

        String month = YearMonth.from(today).toString();
        JsonNode payroll = adminGet("/api/admin/finance/salaries?month=" + month).body();
        assertThat(payroll.get("totalDue").decimalValue()).isEqualByComparingTo("350");

        Res paid = adminPost("/api/admin/finance/salaries", Map.of("employeeId", id, "month", month, "amount", "350"));
        assertThat(paid.status()).isEqualTo(200);
        assertThat(paid.body().get("employeeName").asText()).isEqualTo("سارة");
        assertThat(adminPost("/api/admin/finance/salaries", Map.of("employeeId", id, "month", month, "amount", "350"))
            .status()).isEqualTo(409);
        assertThat(adminPost("/api/admin/finance/salaries", Map.of("employeeId", id,
            "month", YearMonth.from(today).plusMonths(3).toString(), "amount", "350")).status()).isEqualTo(400);

        payroll = adminGet("/api/admin/finance/salaries?month=" + month).body();
        assertThat(payroll.get("totalPaid").decimalValue()).isEqualByComparingTo("350");
        assertThat(payroll.get("totalDue").decimalValue()).isEqualByComparingTo("0");
        assertThat(balance()).isEqualByComparingTo("-350");
        assertThat(adminGet("/api/admin/finance/entries?kind=SALARY&employeeId=" + id).body()).hasSize(1);

        // salaries and expenses come off the dashboard profit
        entry("EXPENSE", "20", "category", "تغليف");
        JsonNode profit = adminGet("/api/admin/dashboard?from=" + today + "&to=" + today).body().get("profit");
        assertThat(profit.get("salaries").decimalValue()).isEqualByComparingTo("350");
        assertThat(profit.get("expenses").decimalValue()).isEqualByComparingTo("20");
        assertThat(profit.get("netProfit").decimalValue()).isEqualByComparingTo("-370");
    }

    @Test
    void dashboardCountsOrdersByStatus() throws Exception {
        long v = product("بلوزة", "5", "15", "أبيض", "L", 10);
        long a = createOrder("COD", v, 1);
        createOrder("COD", v, 1);
        status(a, "CANCELLED");
        JsonNode st = adminGet("/api/admin/dashboard?from=" + today + "&to=" + today).body().get("statuses");
        assertThat(st).hasSize(7);
        Map<String, Integer> n = new HashMap<>();
        st.forEach(x -> n.put(x.get("status").asText(), x.get("count").asInt()));
        assertThat(n).containsEntry("CANCELLED", 1).containsEntry("PREPARING", 1).containsEntry("DELIVERED", 0);
    }

    @Test
    void staffCannotSeeFinance() throws Exception {
        assertThat(staffGet("/api/admin/finance/summary").status()).isEqualTo(403);
        assertThat(staffGet("/api/admin/finance/salaries").status()).isEqualTo(403);
    }
}
