package com.store.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;

import com.store.IntegrationTest;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MvcResult;

class CatalogIT extends IntegrationTest {

    private Map<String, Object> productBody(Object... overrides) {
        var m = new java.util.HashMap<String, Object>(Map.of(
            "categoryId", 1, "name", "جاكيت جلد", "wholesalePrice", "12.50", "salePrice", "25", "status", "ACTIVE"));
        for (int i = 0; i < overrides.length; i += 2) m.put((String) overrides[i], overrides[i + 1]);
        return m;
    }

    @Test
    void createsProductWithVariantsAndInitialStockInTheLog() throws Exception {
        Res r = adminPost("/api/admin/products", productBody("variants", List.of(
            Map.of("color", "أسود", "size", "M", "initialQty", 3),
            Map.of("color", "أحمر", "size", "S"))));
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("variants")).hasSize(2);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM stock_movements WHERE reason = 'RESTOCK'", Integer.class))
            .isEqualTo(1);   // the zero-quantity variant writes no movement
        assertThat(variantsOutOfStepWithLog()).isZero();
    }

    @Test
    void duplicateVariantIsRefusedEvenWithDifferentCaseOrSpaces() throws Exception {
        Res r = adminPost("/api/admin/products", productBody("variants", List.of(
            Map.of("color", "أسود  فاتح ", "size", "m"),
            Map.of("color", "أسود فاتح", "size", "M"))));
        assertThat(r.status()).isEqualTo(409);
        assertThat(r.error()).contains("موجودة مسبقاً");
        assertThat(db.queryForObject("SELECT COUNT(*) FROM products", Integer.class)).isZero();
    }

    @Test
    void addingADuplicateVariantLaterIsRefused() throws Exception {
        long v = product("فستان", "10", "20", "أسود", "L", 1);
        Res r = adminPost("/api/admin/products/" + productId(v) + "/variants", Map.of("color", " أسود", "size", "l"));
        assertThat(r.status()).isEqualTo(409);
    }

    @Test
    void sizesAreStoredUpperCase() throws Exception {
        long v = product("فستان", "10", "20", "أسود", "xl", 1);
        assertThat(db.queryForObject("SELECT size FROM product_variants WHERE id = ?", String.class, v)).isEqualTo("XL");
    }

    @Test
    void pricesNeedAtMostTwoDecimalsAndCannotBeNegativeOrHuge() throws Exception {
        assertThat(adminPost("/api/admin/products", productBody("salePrice", "12.345")).error()).contains("سعر البيع");
        assertThat(adminPost("/api/admin/products", productBody("salePrice", "-1")).status()).isEqualTo(400);
        assertThat(adminPost("/api/admin/products", productBody("salePrice", "123456789012")).status()).isEqualTo(400);
        assertThat(adminPost("/api/admin/products", productBody("salePrice", "19.99")).status()).isEqualTo(200);
    }

    @Test
    void missingFieldsGiveArabicMessages() throws Exception {
        Res r = adminPost("/api/admin/products", productBody("name", " "));
        assertThat(r.status()).isEqualTo(400);
        assertThat(r.error()).isEqualTo("«اسم الموديل» مطلوب");
        assertThat(adminPost("/api/admin/products", "{").error()).contains("بيانات غير صالحة");
        assertThat(adminPost("/api/admin/products", productBody("categoryId", 999)).error()).isEqualTo("التصنيف غير موجود");
        assertThat(adminGet("/api/admin/products/999").error()).isEqualTo("الموديل غير موجود");
    }

    @Test
    void imageUrlsMustBeWebLinks() throws Exception {
        Res r = adminPost("/api/admin/products", productBody("images",
            List.of(Map.of("kind", "FRONT", "url", "javascript:alert(1)"))));
        assertThat(r.status()).isEqualTo(400);
    }

    @Test
    void restockAndManualAdjustFollowTheRules() throws Exception {
        long v = product("بلوزة", "5", "15", "أبيض", "M", 2);
        String path = "/api/admin/variants/" + v + "/stock";

        assertThat(adminPost(path, Map.of("delta", 3, "reason", "RESTOCK")).status()).isEqualTo(200);
        assertThat(stock(v)).isEqualTo(5);
        // restock must add, manual adjust needs a note, orders' reasons are not allowed by hand
        assertThat(adminPost(path, Map.of("delta", -1, "reason", "RESTOCK")).status()).isEqualTo(400);
        assertThat(adminPost(path, Map.of("delta", -1, "reason", "MANUAL_ADJUST")).error()).contains("ملاحظة");
        assertThat(adminPost(path, Map.of("delta", 1, "reason", "ORDER_CREATED")).status()).isEqualTo(400);
        assertThat(adminPost(path, Map.of("delta", 0, "reason", "RESTOCK")).status()).isEqualTo(400);
        assertThat(adminPost(path, Map.of("delta", Integer.MAX_VALUE, "reason", "RESTOCK")).status()).isEqualTo(400);
        // never below zero
        assertThat(adminPost(path, Map.of("delta", -6, "reason", "MANUAL_ADJUST", "note", "جرد")).error())
            .contains("تحت الصفر");
        assertThat(adminPost(path, Map.of("delta", -5, "reason", "MANUAL_ADJUST", "note", "جرد")).status()).isEqualTo(200);
        assertThat(stock(v)).isZero();

        Res log = adminGet("/api/admin/variants/" + v + "/movements");
        assertThat(log.body()).hasSize(3);   // initial, +3, -5
        assertThat(variantsOutOfStepWithLog()).isZero();
    }

    @Test
    void inventoryLowFilterAndSearch() throws Exception {
        product("جاكيت", "10", "20", "أسود", "M", 1);   // at/below threshold 2
        product("فستان", "10", "20", "أحمر", "S", 9);
        Res low = adminGet("/api/admin/inventory?lowOnly=true");
        assertThat(low.body()).hasSize(1);
        assertThat(low.body().get(0).get("productName").asText()).isEqualTo("جاكيت");
        assertThat(adminGet("/api/admin/inventory?q=فست").body()).hasSize(1);
    }

    @Test
    void searchTreatsPercentAndUnderscoreLiterally() throws Exception {
        product("جاكيت", "10", "20", "أسود", "M", 1);
        assertThat(adminGet("/api/admin/products?q=%25").body()).isEmpty();
        assertThat(adminGet("/api/admin/products?q=_").body()).isEmpty();
        assertThat(adminGet("/api/admin/inventory?q=%25").body()).isEmpty();
    }

    @Test
    void deletedProductsDisappearFromListsButKeepTheirRows() throws Exception {
        long v = product("جاكيت", "10", "20", "أسود", "M", 1);
        long p = productId(v);
        assertThat(adminDelete("/api/admin/products/" + p).status()).isEqualTo(200);
        assertThat(adminGet("/api/admin/products").body()).isEmpty();
        assertThat(adminGet("/api/admin/inventory").body()).isEmpty();
        assertThat(db.queryForObject("SELECT deleted_at IS NOT NULL FROM products WHERE id = ?", Boolean.class, p)).isTrue();
    }

    // ------------------------------------------------------------------ uploads

    private Res upload(byte[] bytes) throws Exception {
        MvcResult res = mvc.perform(multipart("/api/admin/uploads/images")
                .file(new MockMultipartFile("file", "photo.png", "image/png", bytes))
                .header("Authorization", "Bearer " + token(ADMIN_PHONE)))
            .andReturn();
        String text = res.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        return new Res(res.getResponse().getStatus(), json.readTree(text));
    }

    @Test
    void uploadAcceptsRealImagesOnly() throws Exception {
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};
        Res ok = upload(png);
        assertThat(ok.status()).isEqualTo(200);
        assertThat(ok.body().get("url").asText()).endsWith(".png");

        assertThat(upload("hello".getBytes()).error()).contains("غير مدعوم");   // fake .png
        assertThat(upload(new byte[0]).error()).isEqualTo("الملف فارغ");
    }
}
