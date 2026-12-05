package com.store.catalog;

import com.store.catalog.CatalogDtos.InventoryRow;
import java.util.List;
import org.springframework.web.bind.annotation.*;

/** Stock levels for the employee area: read only, no prices. Restock and corrections stay admin-only. */
@RestController
@RequestMapping("/api/staff")
public class InventoryStaffController {

    private final InventoryService inventory;

    public InventoryStaffController(InventoryService inventory) {
        this.inventory = inventory;
    }

    @GetMapping("/inventory")
    public List<InventoryRow> inventory(@RequestParam(defaultValue = "false") boolean lowOnly,
                                        @RequestParam(required = false) String q) {
        return inventory.list(lowOnly, q);
    }
}
