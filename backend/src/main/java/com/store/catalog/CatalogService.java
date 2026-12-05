package com.store.catalog;

import com.store.catalog.CatalogDtos.*;
import java.sql.Types;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class CatalogService {

    private final CategoryRepository categories;
    private final ProductRepository products;
    private final VariantRepository variants;
    private final ImageRepository images;
    private final MovementRepository movements;
    private final com.store.finance.FinanceService finance;
    private final NamedParameterJdbcTemplate jdbc;

    public CatalogService(CategoryRepository categories, ProductRepository products, VariantRepository variants,
                          ImageRepository images, MovementRepository movements, NamedParameterJdbcTemplate jdbc,
                          com.store.finance.FinanceService finance) {
        this.finance = finance;
        this.categories = categories;
        this.products = products;
        this.variants = variants;
        this.images = images;
        this.movements = movements;
        this.jdbc = jdbc;
    }

    // ---------- reads ----------
    public List<CategoryDto> categories() {
        return categories.findByActiveTrueOrderBySortOrderAscIdAsc().stream()
            .map(c -> new CategoryDto(c.getId(), c.getName(), c.getSlug())).toList();
    }

    public List<ProductSummary> list(String q, Long categoryId, String status) {
        String sql = """
            SELECT p.id, p.name, p.status, p.wholesale_price, p.sale_price,
                   c.id AS category_id, c.name AS category_name,
                   COALESCE(SUM(v.stock_qty), 0) AS total_stock, COUNT(v.id) AS variant_count,
                   (SELECT i.url FROM product_images i WHERE i.product_id = p.id
                     ORDER BY (i.kind = 'FRONT') DESC, i.sort_order, i.id LIMIT 1) AS image_url
            FROM products p
            JOIN categories c ON c.id = p.category_id
            LEFT JOIN product_variants v ON v.product_id = p.id
            WHERE p.deleted_at IS NULL
              AND (CAST(:categoryId AS BIGINT) IS NULL OR p.category_id = CAST(:categoryId AS BIGINT))
              AND (CAST(:status AS TEXT) IS NULL OR p.status = CAST(:status AS TEXT))
              AND (CAST(:q AS TEXT) IS NULL OR LOWER(p.name) LIKE LOWER(CAST(:q AS TEXT)))
            GROUP BY p.id, c.id
            ORDER BY p.id DESC
            """;
        var params = new MapSqlParameterSource()
            .addValue("categoryId", categoryId, Types.BIGINT)
            .addValue("status", blankToNull(status), Types.VARCHAR)
            .addValue("q", com.store.common.Like.contains(q), Types.VARCHAR);
        return jdbc.query(sql, params, (rs, i) -> new ProductSummary(
            rs.getLong("id"), rs.getString("name"), rs.getString("status"),
            rs.getBigDecimal("wholesale_price"), rs.getBigDecimal("sale_price"),
            rs.getLong("category_id"), rs.getString("category_name"),
            rs.getLong("total_stock"), rs.getLong("variant_count"), rs.getString("image_url")));
    }

    public ProductDetail get(Long id) {
        Product p = findProduct(id);
        List<VariantDto> vs = variants.findByProductIdOrderByColorAscSizeAsc(id).stream().map(CatalogService::toDto).toList();
        List<ImageDto> is = images.findByProductIdOrderBySortOrderAscIdAsc(id).stream().map(CatalogService::toDto).toList();
        return new ProductDetail(p.getId(), p.getCategoryId(), p.getName(), p.getDescription(), p.getStatus().name(),
            p.getWholesalePrice(), p.getSalePrice(), vs, is);
    }

    // ---------- writes ----------
       @Transactional
    public ProductDetail create(ProductCreateRequest r, Long adminId) {
        Product draft = new Product();
        apply(draft, r.categoryId(), r.name(), r.description(), r.wholesalePrice(), r.salePrice(), r.status());
        Long productId = products.saveAndFlush(draft).getId();
        if (r.variants() != null) r.variants().forEach(v -> addVariant(productId, v, adminId));
        if (r.images() != null) r.images().forEach(i -> addImage(productId, i));
        return get(productId);
    }

    @Transactional
    public ProductDetail update(Long id, ProductRequest r) {
        Product p = findProduct(id);
        apply(p, r.categoryId(), r.name(), r.description(), r.wholesalePrice(), r.salePrice(), r.status());
        products.saveAndFlush(p);
        return get(id);
    }

    /** Soft delete: the product disappears from lists, old orders keep working. */
    @Transactional
    public void delete(Long id) {
        Product p = findProduct(id);
        p.setDeletedAt(Instant.now());
        products.saveAndFlush(p);
    }

    @Transactional
    public VariantDto addVariant(Long productId, VariantRequest r, Long adminId) {
        findProduct(productId);
        int qty = r.initialQty() == null ? 0 : r.initialQty();
        ProductVariant v = new ProductVariant();
        v.setProductId(productId);
        v.setColor(clean(r.color()));
        v.setSize(clean(r.size()).toUpperCase(java.util.Locale.ROOT));
        v.setSku(blankToNull(r.sku()));
        v.setStockQty(qty);
        v.setLowStockThreshold(r.lowStockThreshold() == null ? 2 : r.lowStockThreshold());
        v = variants.saveAndFlush(v);
        if (qty > 0) {
            StockMovement m = movements.save(new StockMovement(v.getId(), qty, StockReason.RESTOCK, null, adminId, "المخزون الأول"));
            if (!Boolean.FALSE.equals(r.chargeCash())) finance.recordPurchase(v.getId(), m.getId(), qty, adminId);
        }
        return toDto(v);
    }

    /** Changes the label fields only. Stock changes always go through InventoryService (and are logged). */
    @Transactional
    public VariantDto updateVariant(Long variantId, VariantUpdateRequest r) {
        ProductVariant v = variants.findById(variantId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "القطعة غير موجودة"));
        v.setColor(clean(r.color()));
        v.setSize(clean(r.size()).toUpperCase(java.util.Locale.ROOT));
        v.setSku(blankToNull(r.sku()));
        v.setLowStockThreshold(r.lowStockThreshold());
        return toDto(variants.saveAndFlush(v));
    }

    @Transactional
    public ImageDto addImage(Long productId, ImageRequest r) {
        findProduct(productId);
        String url = r.url().trim();
        if (!url.startsWith("https://") && !url.startsWith("http://")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "رابط الصورة يجب أن يبدأ بـ https://");
        }
        ProductImage img = new ProductImage();
        img.setProductId(productId);
        img.setKind(r.kind());
        img.setColor(blankToNull(r.color()));
        img.setUrl(url);
        img.setSortOrder(r.sortOrder() == null ? 0 : r.sortOrder());
        return toDto(images.saveAndFlush(img));
    }

    @Transactional
    public void deleteImage(Long imageId) {
        if (!images.existsById(imageId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "الصورة غير موجودة");
        }
        images.deleteById(imageId);
    }

    // ---------- helpers ----------
    private Product findProduct(Long id) {
        return products.findByIdAndDeletedAtIsNull(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "الموديل غير موجود"));
    }

    private void apply(Product p, Long categoryId, String name, String description,
                       java.math.BigDecimal wholesale, java.math.BigDecimal sale, ProductStatus status) {
        if (!categories.existsById(categoryId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "التصنيف غير موجود");
        }
        p.setCategoryId(categoryId);
        p.setName(name.trim());
        p.setDescription(blankToNull(description));
        p.setWholesalePrice(wholesale);
        p.setSalePrice(sale);
        p.setStatus(status == null ? ProductStatus.ACTIVE : status);
    }

    /** Trim and squeeze inner spaces, so "أسود  فاتح " and "أسود فاتح" are the same colour. Sizes are also upper-cased (m = M). */
    static String clean(String s) {
        return s == null ? null : s.trim().replaceAll("\\s+", " ");
    }

    static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    static VariantDto toDto(ProductVariant v) {
        return new VariantDto(v.getId(), v.getColor(), v.getSize(), v.getSku(), v.getStockQty(), v.getLowStockThreshold());
    }

    static ImageDto toDto(ProductImage i) {
        return new ImageDto(i.getId(), i.getKind().name(), i.getColor(), i.getUrl(), i.getSortOrder());
    }
}
