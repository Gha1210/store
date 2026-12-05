package com.store.order;

import com.store.order.OrderDtos.ApprovalDto;
import com.store.order.OrderDtos.HistoryDto;
import com.store.order.OrderDtos.OrderDetail;
import com.store.order.OrderDtos.OrderItemDto;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * What employees see of an order. Built from the admin DTO by copying only safe fields, so a field added to
 * the admin side later never leaks here by accident. No wholesale prices, items cost or courier cost.
 */
public final class StaffOrderDtos {
    private StaffOrderDtos() {}

    public record StaffDeliveryRequest(@Size(max = 1000) String deliveryNotes) {}

    public record StaffOrderItem(Long id, Long variantId, Long productId, String productName, String color, String size,
                                 int qty, BigDecimal unitSalePrice, BigDecimal lineTotal, String imageUrl) {
        static StaffOrderItem of(OrderItemDto i) {
            return new StaffOrderItem(i.id(), i.variantId(), i.productId(), i.productName(), i.color(), i.size(),
                i.qty(), i.unitSalePrice(), i.lineTotal(), i.imageUrl());
        }
    }

    public record StaffOrderDetail(Long id, String orderNo, String source, String status, List<String> nextStatuses,
                                   boolean editable, Long customerId, String customerName, String phone,
                                   String governorate, String address, LocalDate deliveryDate, String paymentMethod,
                                   String paymentStatus, String paymentProofUrl, BigDecimal itemsTotal,
                                   BigDecimal deliveryFee, BigDecimal grandTotal, Long adCampaignId,
                                   String adCampaignName, String notes, String deliveryNotes, Long createdById,
                                   String createdByName, Instant createdAt, Instant updatedAt,
                                   List<StaffOrderItem> items, List<HistoryDto> history, ApprovalDto pendingDelete) {
        static StaffOrderDetail of(OrderDetail o) {
            return new StaffOrderDetail(o.id(), o.orderNo(), o.source(), o.status(), o.nextStatuses(), o.editable(),
                o.customerId(), o.customerName(), o.phone(), o.governorate(), o.address(), o.deliveryDate(),
                o.paymentMethod(), o.paymentStatus(), o.paymentProofUrl(), o.itemsTotal(), o.deliveryFee(),
                o.grandTotal(), o.adCampaignId(), o.adCampaignName(), o.notes(), o.deliveryNotes(), o.createdById(),
                o.createdByName(), o.createdAt(), o.updatedAt(),
                o.items().stream().map(StaffOrderItem::of).toList(), o.history(), o.pendingDelete());
        }
    }
}
