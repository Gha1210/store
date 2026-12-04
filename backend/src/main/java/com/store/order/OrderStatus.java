package com.store.order;

import java.util.EnumSet;
import java.util.Set;

public enum OrderStatus {
    PENDING_PAYMENT, PREPARING, SHIPPED, DELIVERED, CANCELLED, RETURNED, REFUSED;

    /** The moves the store agreed on. Anything else is refused by the service. */
    public Set<OrderStatus> next() {
        return switch (this) {
            case PENDING_PAYMENT -> EnumSet.of(PREPARING, CANCELLED);
            case PREPARING -> EnumSet.of(SHIPPED, CANCELLED);
            case SHIPPED -> EnumSet.of(DELIVERED, RETURNED, REFUSED);
            case DELIVERED -> EnumSet.of(RETURNED);
            case CANCELLED, RETURNED, REFUSED -> EnumSet.noneOf(OrderStatus.class);
        };
    }

    /** Items, customer details and payment method can change only before the parcel leaves. */
    public boolean editable() {
        return this == PENDING_PAYMENT || this == PREPARING;
    }

    /** In these states the pieces are back on the shelf (stock was restored on the way in). */
    public boolean stockReturned() {
        return this == CANCELLED || this == RETURNED || this == REFUSED;
    }
}
