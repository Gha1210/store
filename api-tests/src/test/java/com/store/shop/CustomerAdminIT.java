package com.store.shop;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.store.IntegrationTest;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class CustomerAdminIT extends IntegrationTest {

    private static final String SARA = "0781111111";
    private static final String LINA = "0772222222";

    private long orderFor(String name, String phone, long variant) throws Exception {
        var body = new HashMap<>(order("COD", variant, 1));
        body.put("customerName", name);
        body.put("phone", phone);
        Res r = adminPost("/api/admin/orders", body);
        assertThat(r.status()).isEqualTo(200);
        return r.body().get("id").asLong();
    }

    private JsonNode find(JsonNode items, String phone) {
        for (JsonNode n : items) if (n.get("phone").asText().equals(phone)) return n;
        return null;
    }

    @Test
    void oneRowPerPhoneWithOrderCountsAndAccountsWithoutOrders() throws Exception {
        long v = product("فستان", "10.00", "25.00", "أسود", "M", 20);
        long a = orderFor("سارة", SARA, v);
        long b = orderFor("سارة أحمد", SARA, v);
        long c = orderFor("سارة", SARA, v);
        status(a, "SHIPPED"); status(a, "DELIVERED");
        status(b, "SHIPPED"); status(b, "RETURNED");
        status(c, "CANCELLED");
        send(post("/api/public/register"), Map.of("fullName", "لينا", "phone", LINA, "password", "lina-pass-1"), null);

        Res r = adminGet("/api/admin/customers");
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("total").asInt()).isEqualTo(2);
        JsonNode sara = find(r.body().get("items"), SARA);
        assertThat(sara.get("name").asText()).isEqualTo("سارة");   // latest order's name
        assertThat(sara.get("orders").asInt()).isEqualTo(3);
        assertThat(sara.get("delivered").asInt()).isEqualTo(1);
        assertThat(sara.get("returned").asInt()).isEqualTo(1);
        assertThat(sara.get("cancelled").asInt()).isEqualTo(1);
        assertThat(sara.get("spent").decimalValue()).isEqualByComparingTo("25.00");
        assertThat(sara.get("accountId").isNull()).isTrue();
        JsonNode lina = find(r.body().get("items"), LINA);
        assertThat(lina.get("orders").asInt()).isZero();
        assertThat(lina.get("accountId").isNull()).isFalse();
    }

    @Test
    void searchAndFilters() throws Exception {
        long v = product("فستان", "10.00", "25.00", "أسود", "M", 20);
        long a = orderFor("سارة", SARA, v);
        status(a, "SHIPPED"); status(a, "REFUSED");
        orderFor("لينا", LINA, v);
        adminPost("/api/admin/blocked-phones", Map.of("phone", SARA));

        assertThat(adminGet("/api/admin/customers?q=لين").body().get("total").asInt()).isEqualTo(1);
        assertThat(adminGet("/api/admin/customers?q=0781").body().get("items").get(0).get("phone").asText()).isEqualTo(SARA);
        assertThat(adminGet("/api/admin/customers?q=٠٧٨١١").body().get("total").asInt()).isEqualTo(1);
        assertThat(adminGet("/api/admin/customers?filter=returns").body().get("items").get(0).get("phone").asText()).isEqualTo(SARA);
        assertThat(adminGet("/api/admin/customers?filter=open").body().get("items").get(0).get("phone").asText()).isEqualTo(LINA);
        JsonNode blocked = adminGet("/api/admin/customers?filter=blocked").body();
        assertThat(blocked.get("total").asInt()).isEqualTo(1);
        assertThat(blocked.get("items").get(0).get("blocked").asBoolean()).isTrue();
        assertThat(adminGet("/api/admin/customers?filter=nope").status()).isEqualTo(400);
    }

    @Test
    void adminResetsACustomerPasswordAndOnlyForCustomerAccounts() throws Exception {
        send(post("/api/public/register"), Map.of("fullName", "لينا", "phone", LINA, "password", "lina-pass-1"), null);
        long lina = db.queryForObject("SELECT id FROM users WHERE phone = ?", Long.class, LINA);

        assertThat(adminPost("/api/admin/customers/" + lina + "/password", Map.of("password", "new-lina-pass")).status()).isEqualTo(200);
        assertThat(send(post("/api/auth/login"), Map.of("phone", LINA, "password", "new-lina-pass"), null).status()).isEqualTo(200);
        assertThat(adminPost("/api/admin/customers/" + staffId + "/password", Map.of("password", "new-staff-pass")).status()).isEqualTo(404);
        assertThat(adminPost("/api/admin/customers/" + lina + "/password", Map.of("password", "short")).status()).isEqualTo(400);
    }

    @Test
    void employeesCannotSeeCustomers() throws Exception {
        assertThat(staffGet("/api/admin/customers").status()).isEqualTo(403);
    }
}
