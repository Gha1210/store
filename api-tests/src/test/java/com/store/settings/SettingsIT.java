package com.store.settings;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.store.IntegrationTest;
import java.util.Map;
import org.junit.jupiter.api.Test;

class SettingsIT extends IntegrationTest {

    @Test
    void readAndSave() throws Exception {
        Res s = adminGet("/api/admin/settings");
        assertThat(s.body().get("storeWhatsapp").asText()).isEqualTo("0777208145");

        Res u = adminPut("/api/admin/settings", Map.of("deliveryFee", "3.5", "cliqAlias", " AYLASTORE ",
            "storeWhatsapp", "+962 79 111 2222"));
        assertThat(u.status()).isEqualTo(200);
        assertThat(u.body().get("deliveryFee").decimalValue()).isEqualByComparingTo("3.50");
        assertThat(u.body().get("cliqAlias").asText()).isEqualTo("AYLASTORE");
        assertThat(u.body().get("storeWhatsapp").asText()).isEqualTo("0791112222");
        var meta = adminGet("/api/admin/orders/meta").body();
        assertThat(meta.get("storeWhatsapp").asText()).isEqualTo("0791112222");
        assertThat(meta.get("cliqAlias").asText()).isEqualTo("AYLASTORE");
    }

    @Test
    void newFeeAppliesToNewOrdersOnly() throws Exception {
        long v = product("جاكيت", "10", "25", "أسود", "M", 5);
        long before = createOrder("COD", v, 1);
        adminPut("/api/admin/settings", Map.of("deliveryFee", "3"));
        long after = createOrder("COD", v, 1);
        assertThat(adminGet("/api/admin/orders/" + before).body().get("deliveryFee").decimalValue()).isEqualByComparingTo("0");
        assertThat(adminGet("/api/admin/orders/" + after).body().get("deliveryFee").decimalValue()).isEqualByComparingTo("3");
    }

    @Test
    void validation() throws Exception {
        assertThat(adminPut("/api/admin/settings", Map.of("deliveryFee", "-1")).status()).isEqualTo(400);
        assertThat(adminPut("/api/admin/settings", Map.of("deliveryFee", "1000")).status()).isEqualTo(400);
        assertThat(adminPut("/api/admin/settings", Map.of("deliveryFee", "2", "storeWhatsapp", "12345")).error())
            .contains("07XXXXXXXX");
        assertThat(staffGet("/api/admin/settings").status()).isEqualTo(403);
    }

    @Test
    void usersChangeTheirOwnPassword() throws Exception {
        String t = token(STAFF_PHONE);
        Res wrong = send(post("/api/auth/password"), Map.of("currentPassword", "nope", "newPassword", "another-pass"), t);
        assertThat(wrong.error()).contains("الحالية غير صحيحة");
        Res same = send(post("/api/auth/password"), Map.of("currentPassword", PASSWORD, "newPassword", PASSWORD), t);
        assertThat(same.status()).isEqualTo(400);
        Res ok = send(post("/api/auth/password"), Map.of("currentPassword", PASSWORD, "newPassword", "another-pass"), t);
        assertThat(ok.status()).isEqualTo(200);
        assertThat(send(post("/api/auth/login"), Map.of("phone", STAFF_PHONE, "password", "another-pass"), null).status())
            .isEqualTo(200);
    }
}
