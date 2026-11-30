package com.store.catalog;

import com.store.catalog.CatalogDtos.*;
import com.store.security.AuthUser;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin")
public class InventoryAdminController {

    private final InventoryService inventory;

    public InventoryAdminController(InventoryService inventory) {
        this.inventory = inventory;
    }

    @GetMapping("/inventory")
    public List<InventoryRow> inventory(@RequestParam(defaultValue = "false") boolean lowOnly,
                                        @RequestParam(required = false) String q) {
        return inventory.list(lowOnly, q);
    }

    @PostMapping("/variants/{id}/stock")
    public VariantDto adjust(@PathVariable Long id, @Valid @RequestBody StockAdjustRequest r,
                             @AuthenticationPrincipal AuthUser admin) {
        return inventory.adjust(id, r, admin.id());
    }

    @GetMapping("/variants/{id}/movements")
    public List<MovementDto> movements(@PathVariable Long id) {
        return inventory.movements(id);
    }
}
