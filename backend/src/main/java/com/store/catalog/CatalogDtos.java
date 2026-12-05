package com.store.catalog;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public final class CatalogDtos {
    private CatalogDtos() {}

    // ---- responses ----
    public record CategoryDto(Long id, String name, String slug) {}
    public record ProductSummary(Long id, String name, String status, BigDecimal wholesalePrice, BigDecimal salePrice,
                                 Long categoryId, String categoryName, long totalStock, long variantCount, String imageUrl) {}
    public record VariantDto(Long id, String color, String size, String sku, int stockQty, int lowStockThreshold) {}
    public record ImageDto(Long id, String kind, String color, String url, int sortOrder) {}
    public record ProductDetail(Long id, Long categoryId, String name, String description, String status,
                                BigDecimal wholesalePrice, BigDecimal salePrice,
                                List<VariantDto> variants, List<ImageDto> images) {}
    public record InventoryRow(Long variantId, Long productId, String productName, String categoryName,
                               String color, String size, String sku, int stockQty, int lowStockThreshold) {}
    public record MovementDto(Long id, int delta, String reason, Long createdBy, String note, Instant createdAt) {}

    // ---- requests ----
    public record ProductRequest(@NotNull Long categoryId,
                                 @NotBlank @Size(max = 160) String name,
                                 @Size(max = 2000) String description,
                                 @NotNull @DecimalMin("0.00") @Digits(integer = 6, fraction = 2) BigDecimal wholesalePrice,
                                 @NotNull @DecimalMin("0.00") @Digits(integer = 6, fraction = 2) BigDecimal salePrice,
                                 ProductStatus status) {}

    public record ProductCreateRequest(@NotNull Long categoryId,
                                       @NotBlank @Size(max = 160) String name,
                                       @Size(max = 2000) String description,
                                       @NotNull @DecimalMin("0.00") @Digits(integer = 6, fraction = 2) BigDecimal wholesalePrice,
                                       @NotNull @DecimalMin("0.00") @Digits(integer = 6, fraction = 2) BigDecimal salePrice,
                                       ProductStatus status,
                                       @Valid List<VariantRequest> variants,
                                       @Valid List<ImageRequest> images) {}

    public record VariantRequest(@NotBlank @Size(max = 40) String color,
                                 @NotBlank @Size(max = 20) String size,
                                 @Size(max = 60) String sku,
                                 @Min(0) @Max(100000) Integer initialQty,
                                 @Min(0) @Max(10000) Integer lowStockThreshold,
                                 Boolean chargeCash) {}   // first stock is a purchase from the cash box unless false

    public record VariantUpdateRequest(@NotBlank @Size(max = 40) String color,
                                       @NotBlank @Size(max = 20) String size,
                                       @Size(max = 60) String sku,
                                       @NotNull @Min(0) @Max(10000) Integer lowStockThreshold) {}

    public record ImageRequest(@NotNull ImageKind kind,
                               @Size(max = 40) String color,
                               @NotBlank @Size(max = 2000) String url,
                               Integer sortOrder) {}

    public record StockAdjustRequest(@NotNull @Min(-100000) @Max(100000) Integer delta,
                                     @NotNull StockReason reason,
                                     @Size(max = 500) String note,
                                     Boolean chargeCash) {}   // RESTOCK is a purchase from the cash box unless false
}
