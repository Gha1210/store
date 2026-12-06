package com.store.order;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.store.IntegrationTest;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class PhoneCheckIT extends IntegrationTest {

    private static final String PHONE = "0781111111";

    private long orderFor(String address, long variant) throws Exception {
        var body = new HashMap<>(order("COD", variant, 1));
        body.put("phone", PHONE);
        body.put("address", address);
        return adminPost("/api/admin/orders", body).body().get("id").asLong();
    }

    @Test
    void showsTheHistoryAndTheLastAddressToStaff() throws Exception {
        long v = product("فستان", "10.00", "25.00", "أسود", "M", 10);
        long a = orderFor("العنوان القديم", v);
        status(a, "SHIPPED"); status(a, "RETURNED");
        orderFor("العنوان الجديد", v);
        adminPost("/api/admin/blocked-phones", Map.of("phone", PHONE, "reason", "رفضت مرتين"));

        Res r = staffPost("/api/staff/orders/phone-check", Map.of("phone", "+962 78 111 1111"));
        assertThat(r.status()).isEqualTo(200);
        JsonNode c = r.body();
        assertThat(c.get("phone").asText()).isEqualTo(PHONE);
        assertThat(c.get("orders").asInt()).isEqualTo(2);
        assertThat(c.get("open").asInt()).isEqualTo(1);
        assertThat(c.get("returned").asInt()).isEqualTo(1);
        assertThat(c.get("blocked").asBoolean()).isTrue();
        assertThat(c.get("blockReason").asText()).isEqualTo("رفضت مرتين");
        assertThat(c.get("lastAddress").asText()).isEqualTo("العنوان الجديد");
        assertThat(c.has("spent")).isFalse();
    }

    @Test
    void newPhoneHasNoHistoryAndBadPhoneIsRefused() throws Exception {
        JsonNode c = staffPost("/api/staff/orders/phone-check", Map.of("phone", "0799999999")).body();
        assertThat(c.get("orders").asInt()).isZero();
        assertThat(c.get("lastName").isNull()).isTrue();
        assertThat(staffPost("/api/staff/orders/phone-check", Map.of("phone", "123")).status()).isEqualTo(400);
    }
}
