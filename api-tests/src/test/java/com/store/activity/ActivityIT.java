package com.store.activity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.store.IntegrationTest;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class ActivityIT extends IntegrationTest {

    private List<String> actions(JsonNode page) {
        List<String> out = new ArrayList<>();
        page.get("items").forEach(n -> out.add(n.get("action").asText()));
        return out;
    }

    @Test
    void oneFeedNewestFirstFromEveryHistory() throws Exception {
        long v = product("فستان سهرة", "10.00", "25.00", "أسود", "M", 5);
        long pid = productId(v);
        adminPost("/api/admin/variants/" + v + "/stock",
            Map.of("delta", -1, "reason", "MANUAL_ADJUST", "note", "قطعة تالفة"));
        long order = createOrder("COD", v, 1);
        status(order, "SHIPPED");
        adminPost("/api/admin/blocked-phones", Map.of("phone", "0781111111"));

        Res r = adminGet("/api/admin/activity");
        assertThat(r.status()).isEqualTo(200);
        assertThat(actions(r.body())).startsWith("PHONE_BLOCKED", "ORDER_STATUS", "ORDER_CREATED", "STOCK_ADJUST")
            .contains("PRODUCT_CREATED", "STOCK_RESTOCK");

        JsonNode status = r.body().get("items").get(1);
        assertThat(status.get("label").asText()).startsWith("A-");
        assertThat(status.get("details").get("to").asText()).isEqualTo("SHIPPED");
        assertThat(status.get("actorName").asText()).isEqualTo("Test Admin");

        JsonNode adjust = r.body().get("items").get(3);
        assertThat(adjust.get("label").asText()).isEqualTo("فستان سهرة");
        assertThat(adjust.get("entityId").asLong()).isEqualTo(pid);
        assertThat(adjust.get("details").get("delta").asInt()).isEqualTo(-1);
        assertThat(adjust.get("details").get("note").asText()).isEqualTo("قطعة تالفة");
    }

    @Test
    void productEditsLogWhatChanged() throws Exception {
        long pid = productId(product("بلوزة", "8.00", "20.00", "أبيض", "S", 1));
        adminPut("/api/admin/products/" + pid, Map.of("categoryId", 1, "name", "بلوزة صيفية",
            "wholesalePrice", "8.00", "salePrice", "18.00", "status", "ACTIVE"));
        adminDelete("/api/admin/products/" + pid);

        JsonNode items = adminGet("/api/admin/activity?group=stock").body().get("items");
        assertThat(items.get(0).get("action").asText()).isEqualTo("PRODUCT_DELETED");
        JsonNode upd = items.get(1);
        assertThat(upd.get("action").asText()).isEqualTo("PRODUCT_UPDATED");
        assertThat(upd.get("details").get("oldName").asText()).isEqualTo("بلوزة");
        assertThat(upd.get("details").get("salePrice").get(0).decimalValue()).isEqualByComparingTo("20.00");
        assertThat(upd.get("details").get("salePrice").get(1).decimalValue()).isEqualByComparingTo("18.00");
        assertThat(upd.get("details").has("wholesalePrice")).isFalse();
    }

    @Test
    void filtersByGroupActorSearchAndWebsite() throws Exception {
        long v = product("جاكيت", "10.00", "30.00", "أسود", "L", 5);
        long staffOrder = send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/staff/orders"),
            order("COD", v, 1), token(STAFF_PHONE)).body().get("id").asLong();
        send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/public/orders"),
            Map.of("customerName", "زبونة", "phone", "0795555555", "governorate", "عمّان", "address", "الجبيهة",
                "paymentMethod", "COD", "items", List.of(Map.of("variantId", v, "qty", 1))), null);

        JsonNode byStaff = adminGet("/api/admin/activity?actor=" + staffId).body();
        assertThat(actions(byStaff)).containsExactly("ORDER_CREATED");
        assertThat(byStaff.get("items").get(0).get("entityId").asLong()).isEqualTo(staffOrder);

        JsonNode website = adminGet("/api/admin/activity?actor=0").body();
        assertThat(actions(website)).containsExactly("ORDER_CREATED");

        assertThat(adminGet("/api/admin/activity?group=team").body().get("total").asInt()).isZero();
        assertThat(adminGet("/api/admin/activity?q=جاكيت").body().get("total").asInt()).isGreaterThanOrEqualTo(1);
        assertThat(adminGet("/api/admin/activity?from=2000-01-01&to=2000-01-02").body().get("total").asInt()).isZero();
        assertThat(adminGet("/api/admin/activity?group=nope").status()).isEqualTo(400);
    }

    @Test
    void actorsIncludeDeletedStaffAndEmployeesCannotReadTheLog() throws Exception {
        assertThat(staffGet("/api/admin/activity").status()).isEqualTo(403);
        adminPost("/api/admin/employees/" + staffId + "/delete", null);
        JsonNode actors = adminGet("/api/admin/activity/actors").body();
        assertThat(actors).hasSize(2);
        assertThat(actors.get(1).get("deleted").asBoolean()).isTrue();
    }
}
