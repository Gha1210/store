package com.store.catalog;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "stock_movements")
public class StockMovement {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "variant_id", nullable = false)
    private Long variantId;
    @Column(nullable = false)
    private int delta;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private StockReason reason;
    @Column(name = "order_id")
    private Long orderId;
    @Column(name = "created_by")
    private Long createdBy;
    private String note;
    @Column(name = "created_at", insertable = false, updatable = false)
    private Instant createdAt;

    protected StockMovement() {}

    public StockMovement(Long variantId, int delta, StockReason reason, Long orderId, Long createdBy, String note) {
        this.variantId = variantId;
        this.delta = delta;
        this.reason = reason;
        this.orderId = orderId;
        this.createdBy = createdBy;
        this.note = note;
    }

    public Long getId() { return id; }
    public int getDelta() { return delta; }
    public StockReason getReason() { return reason; }
    public Long getCreatedBy() { return createdBy; }
    public String getNote() { return note; }
    public Instant getCreatedAt() { return createdAt; }
}
