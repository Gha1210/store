package com.store.catalog;

/** Must match the CHECK constraint on stock_movements.reason. */
public enum StockReason {
    ORDER_CREATED, ORDER_CANCELLED, ORDER_DELETED, ORDER_EDITED,
    RETURNED, REFUSED, MANUAL_ADJUST, RESTOCK
}
