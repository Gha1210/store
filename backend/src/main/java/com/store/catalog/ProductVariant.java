package com.store.catalog;

import jakarta.persistence.*;

/** Inventory lives here: one row per product + color + size. */
@Entity
@Table(name = "product_variants")
public class ProductVariant {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "product_id", nullable = false)
    private Long productId;
    @Column(nullable = false)
    private String color;
    @Column(nullable = false)
    private String size;
    private String sku;
    @Column(name = "stock_qty", nullable = false)
    private int stockQty;
    @Column(name = "low_stock_threshold", nullable = false)
    private int lowStockThreshold = 2;
    @Version
    private Long version;   // optimistic locking: two admins changing the same stock can't overwrite each other

    public Long getId() { return id; }
    public Long getProductId() { return productId; }
    public void setProductId(Long productId) { this.productId = productId; }
    public String getColor() { return color; }
    public void setColor(String color) { this.color = color; }
    public String getSize() { return size; }
    public void setSize(String size) { this.size = size; }
    public String getSku() { return sku; }
    public void setSku(String sku) { this.sku = sku; }
    public int getStockQty() { return stockQty; }
    public void setStockQty(int stockQty) { this.stockQty = stockQty; }
    public int getLowStockThreshold() { return lowStockThreshold; }
    public void setLowStockThreshold(int t) { this.lowStockThreshold = t; }
}
