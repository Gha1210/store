package com.store.order;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** Admin-side order DTOs. They include wholesale prices, so never return them from /api/staff/**. */
public final class OrderDtos {
    private OrderDtos() {}

    // ---- requests ----
    public record OrderItemRequest(@NotNull Long variantId, @NotNull @Min(1) @Max(99) Integer qty) {}

    /** Used to create an order and to edit one while it is still editable. */
    public record OrderRequest(@NotBlank @Size(max = 120) String customerName,
                               @NotBlank @Size(max = 20) String phone,
                               @NotBlank @Size(max = 40) String governorate,
                               @NotBlank @Size(max = 500) String address,
                               LocalDate deliveryDate,
                               /** What the customer pays for delivery; null = the default from settings. */
                               @DecimalMin("0.00") @DecimalMax("999.99") @Digits(integer = 3, fraction = 2) BigDecimal deliveryFee,
                               @NotNull PaymentMethod paymentMethod,
                               Long adCampaignId,
                               @Size(max = 1000) String notes,
                               @NotEmpty @Size(max = 30) @Valid List<@NotNull OrderItemRequest> items) {}

    public record StatusRequest(@NotNull OrderStatus status, @Size(max = 500) String note) {}

    public record PaymentRequest(@NotNull PaymentStatus paymentStatus, @Size(max = 2000) String proofUrl) {}

    public record DeliveryRequest(@Size(max = 1000) String deliveryNotes,
                                  @DecimalMin("0.00") @DecimalMax("999.99") @Digits(integer = 3, fraction = 2) BigDecimal deliveryCost) {}

    public record DeleteRequest(@Size(max = 500) String reason) {}

    public record DecisionRequest(@NotNull Boolean approve, @Size(max = 500) String note) {}

    // ---- responses ----
    public record OrderSummary(Long id, String orderNo, String source, String status, String paymentMethod,
                               String paymentStatus, String customerName, String phone, String governorate,
                               long itemCount, BigDecimal grandTotal, String createdByName, Instant createdAt,
                               boolean deletePending) {}

    public record OrderPage(List<OrderSummary> items, long total, int page, int size) {}

    public record OrderItemDto(Long id, Long variantId, Long productId, String productName, String color, String size,
                               int qty, BigDecimal unitSalePrice, BigDecimal unitWholesalePrice, BigDecimal lineTotal,
                               String imageUrl) {}

    public record HistoryDto(String fromStatus, String toStatus, String changedByName, String note, Instant changedAt) {}

    public record ApprovalDto(Long id, String type, Long orderId, String orderNo, String requestedByName, String reason,
                              String status, String decidedByName, String decisionNote, Instant createdAt,
                              Instant decidedAt) {}

    public record OrderDetail(Long id, String orderNo, String source, String status, List<String> nextStatuses,
                              boolean editable, Long customerId, String customerName, String phone, String governorate,
                              String address, LocalDate deliveryDate, String paymentMethod, String paymentStatus,
                              String paymentProofUrl, BigDecimal itemsTotal, BigDecimal deliveryFee,
                              BigDecimal grandTotal, BigDecimal deliveryCost, BigDecimal itemsCost,
                              Long adCampaignId, String adCampaignName, String notes, String deliveryNotes,
                              Long createdById, String createdByName, Instant createdAt, Instant updatedAt,
                              List<OrderItemDto> items, List<HistoryDto> history, ApprovalDto pendingDelete) {}

    /** One sellable piece for the order form's picker. */
    public record VariantOption(Long variantId, Long productId, String productName, String color, String size,
                                int stockQty, BigDecimal salePrice, String imageUrl, String productStatus) {}

    public record Option(Long id, String name) {}

    /** What the order screens need besides the orders themselves. */
    public record OrderMeta(BigDecimal deliveryFee, String cliqAlias, String storeWhatsapp, List<Option> campaigns,
                            List<Option> staff) {}
}
