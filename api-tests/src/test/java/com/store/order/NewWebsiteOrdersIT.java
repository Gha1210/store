package com.store.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.store.IntegrationTest;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class NewWebsiteOrdersIT extends IntegrationTest {

    private long websiteOrder(long variant, String phone) throws Exception {
        Res r = send(post("/api/public/orders"), Map.of("customerName", "زبونة", "phone", phone, "governorate", "عمّان",
            "address", "الجبيهة", "paymentMethod", "COD", "items", List.of(Map.of("variantId", variant, "qty", 1))), null);
        assertThat(r.status()).isEqualTo(200);
        return db.queryForObject("SELECT id FROM orders WHERE order_no = ?", Long.class, r.body().get("orderNo").asText());
    }

    private long count() throws Exception {
        return staffGet("/api/staff/orders/new-website").body().get("count").asLong();
    }

    @Test
    void countsWebsiteOrdersUntilSomeoneOnTheTeamTouchesThem() throws Exception {
        long v = product("فستان", "10.00", "25.00", "أسود", "M", 10);
        long a = websiteOrder(v, "0781111111");
        long b = websiteOrder(v, "0782222222");
        websiteOrder(v, "0783333333");
        createOrder("COD", v, 1);   // entered by the admin: never "new"

        assertThat(count()).isEqualTo(3);
        assertThat(staffGet("/api/staff/orders/new-website").body().get("newestAt").isNull()).isFalse();

        status(a, "SHIPPED");                                               // status change
        adminPost("/api/admin/orders/" + b + "/payment", Map.of("paymentStatus", "PAID"));   // payment change
        assertThat(count()).isEqualTo(1);

        Res list = adminGet("/api/admin/orders?newWebsite=true");
        assertThat(list.body().get("total").asInt()).isEqualTo(1);
        assertThat(staffGet("/api/staff/orders?newWebsite=true").body().get("total").asInt()).isEqualTo(1);
    }

    @Test
    void zeroWhenNothingIsWaiting() throws Exception {
        Res r = adminGet("/api/staff/orders/new-website");
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("count").asLong()).isZero();
        assertThat(r.body().get("newestAt").isNull()).isTrue();
    }
}
