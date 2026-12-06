package com.store.reports;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.store.IntegrationTest;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

class ExportIT extends IntegrationTest {

    private MvcResult download(String path, String phone) throws Exception {
        return mvc.perform(get(path).header("Authorization", "Bearer " + token(phone))).andReturn();
    }

    private String text(MvcResult r) {
        return new String(r.getResponse().getContentAsByteArray(), StandardCharsets.UTF_8);
    }

    @Test
    void ordersCsvOpensInExcelWithArabicAndKeepsPhoneZeros() throws Exception {
        long v = product("فستان", "10.00", "25.00", "أسود", "M", 5);
        var body = new HashMap<>(order("COD", v, 2));
        body.put("customerName", "=HYPERLINK(\"x\")");   // must not become a formula
        body.put("notes", "قالت \"بسرعة\"");
        long id = adminPost("/api/admin/orders", body).body().get("id").asLong();
        status(id, "SHIPPED");

        MvcResult r = download("/api/admin/export/orders", ADMIN_PHONE);
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        assertThat(r.getResponse().getHeader("Content-Disposition")).contains("ayla-orders-").contains(".csv");
        String csv = text(r);
        assertThat(csv).startsWith("﻿\"رقم الطلب\"");
        assertThat(csv).contains("=\"0791234567\"");
        assertThat(csv).contains("\"'=HYPERLINK(\"\"x\"\")\"");
        assertThat(csv).contains("\"قالت \"\"بسرعة\"\"\"");
        assertThat(csv).contains("\"تم الشحن\"").contains(",50.00,").contains(",20.00,");   // total and wholesale cost
        assertThat(csv.split("\r\n")).hasSize(2);
    }

    @Test
    void orderLinesAndCashAndFilters() throws Exception {
        long v = product("بلوزة", "8.00", "20.00", "أبيض", "S", 5);
        long id = createOrder("COD", v, 3);
        status(id, "SHIPPED"); status(id, "DELIVERED");

        String lines = text(download("/api/admin/export/order-items", ADMIN_PHONE));
        assertThat(lines).contains("\"بلوزة\"").contains(",3,20.00,8.00,60.00,36.00");
        assertThat(text(download("/api/admin/export/orders?status=CANCELLED", ADMIN_PHONE)).split("\r\n")).hasSize(1);

        String cash = text(download("/api/admin/export/cash", ADMIN_PHONE));
        assertThat(cash).startsWith("﻿\"التاريخ\"").contains("\"طلب\"");
    }

    @Test
    void adminOnlyAndBadInput() throws Exception {
        assertThat(download("/api/admin/export/orders", STAFF_PHONE).getResponse().getStatus()).isEqualTo(403);
        assertThat(download("/api/admin/export/orders?status=NOPE", ADMIN_PHONE).getResponse().getStatus()).isEqualTo(400);
        assertThat(download("/api/admin/export/cash?from=2020-01-01&to=2026-01-01", ADMIN_PHONE).getResponse().getStatus()).isEqualTo(400);
    }
}
