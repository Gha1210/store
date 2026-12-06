package com.store.catalog;

import com.store.catalog.CatalogDtos.*;
import com.store.security.AuthUser;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** Everything under /api/admin/** is admin-only (see SecurityConfig). */
@RestController
@RequestMapping("/api/admin")
public class CatalogAdminController {

    private final CatalogService catalog;

    public CatalogAdminController(CatalogService catalog) {
        this.catalog = catalog;
    }

    @GetMapping("/categories")
    public List<CategoryDto> categories() { return catalog.categories(); }

    @GetMapping("/products")
    public List<ProductSummary> products(@RequestParam(required = false) String q,
                                         @RequestParam(required = false) Long categoryId,
                                         @RequestParam(required = false) String status) {
        return catalog.list(q, categoryId, status);
    }

    @GetMapping("/products/{id}")
    public ProductDetail product(@PathVariable Long id) { return catalog.get(id); }

    @PostMapping("/products")
    public ProductDetail create(@Valid @RequestBody ProductCreateRequest r, @AuthenticationPrincipal AuthUser admin) {
        return catalog.create(r, admin.id());
    }

    @PutMapping("/products/{id}")
    public ProductDetail update(@PathVariable Long id, @Valid @RequestBody ProductRequest r,
                                @AuthenticationPrincipal AuthUser admin) {
        return catalog.update(id, r, admin.id());
    }

    @DeleteMapping("/products/{id}")
    public Map<String, Boolean> delete(@PathVariable Long id, @AuthenticationPrincipal AuthUser admin) {
        catalog.delete(id, admin.id());
        return Map.of("ok", true);
    }

    @PostMapping("/products/{id}/variants")
    public VariantDto addVariant(@PathVariable Long id, @Valid @RequestBody VariantRequest r,
                                 @AuthenticationPrincipal AuthUser admin) {
        return catalog.addVariantLogged(id, r, admin.id());
    }

    @PutMapping("/variants/{id}")
    public VariantDto updateVariant(@PathVariable Long id, @Valid @RequestBody VariantUpdateRequest r) {
        return catalog.updateVariant(id, r);
    }

    @PostMapping("/products/{id}/images")
    public ImageDto addImage(@PathVariable Long id, @Valid @RequestBody ImageRequest r) {
        return catalog.addImage(id, r);
    }

    @DeleteMapping("/images/{id}")
    public Map<String, Boolean> deleteImage(@PathVariable Long id) {
        catalog.deleteImage(id);
        return Map.of("ok", true);
    }
}
