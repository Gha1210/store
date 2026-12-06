package com.store.reports;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.store.IntegrationTest;
import java.util.Map;
import org.junit.jupiter.api.Test;

class ProductReportIT extends IntegrationTest {

    private JsonNode row(JsonNode report, long productId) {
        for (JsonNode p : report.get("products")) if (p.get("id").asLong() == productId) return p;
        return null;
    }

    @Test
    void countsOrderedDeliveredReturnedAndProfitPerProductAndSize() throws Exception {
        long m = product("فستان", "10.00", "25.00", "أسود", "M", 10);
        long pid = productId(m);
        long l = adminPost("/api/admin/products/" + pid + "/variants", Map.of("color", "أسود", "size", "L", "initialQty", 4))
            .body().get("id").asLong();
        long idle = productId(product("جاكيت", "20.00", "40.00", "بني", "S", 3));

        long a = createOrder("COD", m, 2);
        status(a, "SHIPPED"); status(a, "DELIVERED");
        long b = createOrder("COD", l, 1);
        status(b, "SHIPPED"); status(b, "RETURNED");
        long c = createOrder("COD", m, 1);
        status(c, "CANCELLED");
        createOrder("COD", l, 1);   // still open

        JsonNode r = adminGet("/api/admin/reports/products").body();
        JsonNode dress = row(r, pid);
        assertThat(dress.get("ordered").asInt()).isEqualTo(4);      // 2 + 1 + 1, the cancelled one left out
        assertThat(dress.get("delivered").asInt()).isEqualTo(2);
        assertThat(dress.get("returned").asInt()).isEqualTo(1);
        assertThat(dress.get("revenue").decimalValue()).isEqualByComparingTo("50.00");
        assertThat(dress.get("profit").decimalValue()).isEqualByComparingTo("30.00");
        assertThat(dress.get("stock").asInt()).isEqualTo(8 + 4 - 1);   // M 10-2, L back to 4-1 open
        assertThat(dress.get("lastOrderedAt").isNull()).isFalse();
        JsonNode sizeL = dress.get("variants").get(0).get("size").asText().equals("L")
            ? dress.get("variants").get(0) : dress.get("variants").get(1);
        assertThat(sizeL.get("returned").asInt()).isEqualTo(1);

        JsonNode jacket = row(r, idle);
        assertThat(jacket.get("ordered").asInt()).isZero();
        assertThat(jacket.get("stock").asInt()).isEqualTo(3);
        assertThat(jacket.get("lastOrderedAt").isNull()).isTrue();
    }

    @Test
    void periodFiltersAndDeletedProductsOnlyWithSales() throws Exception {
        long v = product("بلوزة", "5.00", "12.00", "أبيض", "M", 5);
        long gone = productId(product("قديم", "5.00", "12.00", "أبيض", "M", 5));
        createOrder("COD", v, 1);
        adminDelete("/api/admin/products/" + gone);

        JsonNode old = adminGet("/api/admin/reports/products?from=2020-01-01&to=2020-01-31").body();
        assertThat(row(old, productId(v)).get("ordered").asInt()).isZero();
        assertThat(row(old, gone)).isNull();
        assertThat(adminGet("/api/admin/reports/products?from=2026-02-01&to=2026-01-01").status()).isEqualTo(400);
        assertThat(adminGet("/api/admin/reports/products?from=2020-01-01&to=2026-01-01").status()).isEqualTo(400);
        assertThat(staffGet("/api/admin/reports/products").status()).isEqualTo(403);
    }
}
