package com.store.order;

import com.store.order.OrderDtos.*;
import com.store.security.AuthUser;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** Admin order screens. /api/admin/** is admin-only (SecurityConfig); staff get their own endpoints in Step 7. */
@RestController
@RequestMapping("/api/admin")
public class OrderAdminController {

    private final OrderService orders;

    public OrderAdminController(OrderService orders) {
        this.orders = orders;
    }

    @GetMapping("/orders")
    public OrderPage list(@RequestParam(required = false) String q,
                          @RequestParam(required = false) String status,
                          @RequestParam(required = false) String paymentStatus,
                          @RequestParam(required = false) String source,
                          @RequestParam(required = false) Long createdBy,
                          @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                          @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                          @RequestParam(defaultValue = "false") boolean deletePending,
                          @RequestParam(defaultValue = "false") boolean newWebsite,
                          @RequestParam(defaultValue = "0") int page,
                          @RequestParam(defaultValue = "25") int size) {
        return orders.list(q, status, paymentStatus, source, createdBy, from, to, deletePending, newWebsite, page, size);
    }

    @GetMapping("/orders/meta")
    public OrderMeta meta() { return orders.meta(); }

    @GetMapping("/orders/variant-options")
    public List<VariantOption> variantOptions(@RequestParam(required = false) String q) {
        return orders.variantOptions(q);
    }

    @GetMapping("/orders/{id}")
    public OrderDetail get(@PathVariable Long id) { return orders.get(id); }

    @PostMapping("/orders")
    public OrderDetail create(@Valid @RequestBody OrderRequest r, @AuthenticationPrincipal AuthUser admin) {
        return orders.create(r, admin);
    }

    @PutMapping("/orders/{id}")
    public OrderDetail update(@PathVariable Long id, @Valid @RequestBody OrderRequest r,
                              @AuthenticationPrincipal AuthUser admin) {
        return orders.update(id, r, admin);
    }

    @PostMapping("/orders/{id}/status")
    public OrderDetail status(@PathVariable Long id, @Valid @RequestBody StatusRequest r,
                              @AuthenticationPrincipal AuthUser admin) {
        return orders.changeStatus(id, r, admin);
    }

    @PostMapping("/orders/{id}/payment")
    public OrderDetail payment(@PathVariable Long id, @Valid @RequestBody PaymentRequest r,
                               @AuthenticationPrincipal AuthUser admin) {
        return orders.changePayment(id, r, admin);
    }

    @PostMapping("/orders/{id}/delivery")
    public OrderDetail delivery(@PathVariable Long id, @Valid @RequestBody DeliveryRequest r,
                                @AuthenticationPrincipal AuthUser admin) {
        return orders.changeDelivery(id, r, admin);
    }

    /** POST rather than DELETE so the reason can travel in a body. */
    @PostMapping("/orders/{id}/delete")
    public Map<String, Boolean> delete(@PathVariable Long id, @Valid @RequestBody(required = false) DeleteRequest r,
                                       @AuthenticationPrincipal AuthUser admin) {
        return Map.of("deleted", orders.delete(id, r == null ? null : r.reason(), admin));
    }

    @GetMapping("/approvals")
    public List<ApprovalDto> approvals(@RequestParam(required = false) String status) {
        return orders.approvals(status, null);
    }

    @PostMapping("/approvals/{id}/decision")
    public ApprovalDto decide(@PathVariable Long id, @Valid @RequestBody DecisionRequest r,
                              @AuthenticationPrincipal AuthUser admin) {
        return orders.decide(id, r, admin);
    }
}
