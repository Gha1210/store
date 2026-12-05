package com.store.catalog;

import com.store.catalog.CatalogDtos.*;
import java.sql.Types;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class InventoryService {

    private final VariantRepository variants;
    private final MovementRepository movements;
    private final NamedParameterJdbcTemplate jdbc;
    private final com.store.finance.FinanceService finance;

    public InventoryService(VariantRepository variants, MovementRepository movements, NamedParameterJdbcTemplate jdbc,
                            com.store.finance.FinanceService finance) {
        this.finance = finance;
        this.variants = variants;
        this.movements = movements;
        this.jdbc = jdbc;
    }

    public List<InventoryRow> list(boolean lowOnly, String q) {
        String sql = """
            SELECT v.id AS variant_id, p.id AS product_id, p.name AS product_name, c.name AS category_name,
                   v.color, v.size, v.sku, v.stock_qty, v.low_stock_threshold
            FROM product_variants v
            JOIN products p ON p.id = v.product_id AND p.deleted_at IS NULL
            JOIN categories c ON c.id = p.category_id
            WHERE (:lowOnly = FALSE OR v.stock_qty <= v.low_stock_threshold)
              AND (CAST(:q AS TEXT) IS NULL OR LOWER(p.name) LIKE LOWER(CAST(:q AS TEXT)))
            ORDER BY (v.stock_qty <= v.low_stock_threshold) DESC, p.name, v.color, v.size
            """;
        var params = new MapSqlParameterSource()
            .addValue("lowOnly", lowOnly, Types.BOOLEAN)
            .addValue("q", com.store.common.Like.contains(q), Types.VARCHAR);
        return jdbc.query(sql, params, (rs, i) -> new InventoryRow(
            rs.getLong("variant_id"), rs.getLong("product_id"), rs.getString("product_name"), rs.getString("category_name"),
            rs.getString("color"), rs.getString("size"), rs.getString("sku"),
            rs.getInt("stock_qty"), rs.getInt("low_stock_threshold")));
    }

    /**
     * The only way an admin changes stock by hand. Updates the quantity and writes the log row in one
     * transaction. The @Version column makes a concurrent change fail with a 409 instead of being lost.
     */
    @Transactional
    public VariantDto adjust(Long variantId, StockAdjustRequest r, Long adminId) {
        if (r.reason() != StockReason.RESTOCK && r.reason() != StockReason.MANUAL_ADJUST) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "نوع الحركة غير مسموح هنا");
        }
        if (r.delta() == 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "الكمية يجب ألا تكون صفراً");
        }
        if (r.reason() == StockReason.RESTOCK && r.delta() < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "إضافة المخزون يجب أن تكون بقيمة موجبة");
        }
        if (r.reason() == StockReason.MANUAL_ADJUST && (r.note() == null || r.note().isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "التصحيح اليدوي يحتاج ملاحظة توضح السبب");
        }
        ProductVariant v = variants.findById(variantId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "القطعة غير موجودة"));
        int newQty = v.getStockQty() + r.delta();
        if (newQty < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "لا يمكن أن ينزل المخزون تحت الصفر");
        }
        v.setStockQty(newQty);
        variants.saveAndFlush(v);
        StockMovement m = movements.save(new StockMovement(variantId, r.delta(), r.reason(), null, adminId, CatalogService.blankToNull(r.note())));
        if (r.reason() == StockReason.RESTOCK && !Boolean.FALSE.equals(r.chargeCash())) {
            finance.recordPurchase(variantId, m.getId(), r.delta(), adminId);
        }
        return CatalogService.toDto(v);
    }

    public List<MovementDto> movements(Long variantId) {
        return movements.findTop100ByVariantIdOrderByIdDesc(variantId).stream()
            .map(m -> new MovementDto(m.getId(), m.getDelta(), m.getReason().name(), m.getCreatedBy(), m.getNote(), m.getCreatedAt()))
            .toList();
    }
}
