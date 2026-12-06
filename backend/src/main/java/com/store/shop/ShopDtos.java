package com.store.shop;

import com.store.order.OrderDtos.OrderItemRequest;
import com.store.order.PaymentMethod;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * What the public storefront and signed-in customers see. Nothing here may carry wholesale prices,
 * delivery cost, staff names, internal notes or other customers' data.
 */
public final class ShopDtos {
    private ShopDtos() {}

    // ---- catalog ----
    public record ShopCategory(Long id, String name, String slug) {}

    public record ShopMeta(BigDecimal deliveryFee, String cliqAlias, String storeWhatsapp,
                           List<String> governorates, List<ShopCategory> categories) {}

    /** One tile in a product grid. */
    public record ProductCard(Long id, String name, BigDecimal salePrice, String categorySlug, String categoryName,
                              String imageUrl, String hoverImageUrl, List<String> colors, boolean inStock) {}

    public record ProductPage(List<ProductCard> items, long total, int page, int size) {}

    /** available is capped (never the real shelf count above the cap); lowStock = "only a few left". */
    public record ShopVariant(Long id, String color, String size, int available, boolean lowStock) {}

    public record ShopImage(String kind, String color, String url) {}

    public record ProductView(Long id, String name, String description, BigDecimal salePrice,
                              ShopCategory category, List<ShopImage> images, List<ShopVariant> variants,
                              boolean inStock) {}

    // ---- checkout ----
    public record CheckoutRequest(@NotBlank @Size(max = 120) String customerName,
                                  @NotBlank @Size(max = 20) String phone,
                                  @NotBlank @Size(max = 40) String governorate,
                                  @NotBlank @Size(max = 500) String address,
                                  @NotNull PaymentMethod paymentMethod,
                                  @Size(max = 1000) String notes,
                                  @NotEmpty @Size(max = 30) @Valid List<@NotNull OrderItemRequest> items,
                                  /** Items total the cart showed; the order is refused if prices moved since. */
                                  @DecimalMin("0.00") @Digits(integer = 7, fraction = 2) BigDecimal expectedItemsTotal) {}

    public record TrackRequest(@NotBlank @Size(max = 20) String orderNo, @NotBlank @Size(max = 20) String phone) {}

    public record ShopOrderItem(Long productId, String productName, String color, String size, int qty,
                                BigDecimal unitPrice, BigDecimal lineTotal, String imageUrl) {}

    /** One step in the order's life, without who did it or internal notes. */
    public record ShopStep(String status, Instant at) {}

    public record ShopOrder(String orderNo, String status, String paymentMethod, String paymentStatus,
                            String customerName, String phone, String governorate, String address, String notes,
                            List<ShopOrderItem> items, BigDecimal itemsTotal, BigDecimal deliveryFee,
                            BigDecimal grandTotal, Instant createdAt, List<ShopStep> steps,
                            /** set only while a CliQ transfer is still awaited */
                            String cliqAlias, String storeWhatsapp) {}

    public record ShopOrderSummary(String orderNo, String status, String paymentMethod, String paymentStatus,
                                   long itemCount, BigDecimal grandTotal, Instant createdAt, String imageUrl) {}

    // ---- customer account ----
    public record RegisterRequest(@NotBlank @Size(max = 120) String fullName,
                                  @NotBlank @Size(max = 20) String phone,
                                  @NotBlank @Size(min = 8, max = 72) String password) {}

    public record ProfileRequest(@NotBlank @Size(max = 120) String fullName) {}

    public record Profile(String fullName, String phone) {}
}
