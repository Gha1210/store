package com.store.order;

import com.store.order.OrderDtos.*;
import com.store.order.StaffOrderDtos.*;
import com.store.security.AuthUser;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/**
 * Orders for the employee area (/api/staff/**, employees and admins). Same rules as the admin screens, except:
 * answers never carry wholesale prices or courier cost, a delete becomes a request for the admin, only the
 * admin can undo a confirmed payment, and the courier cost cannot be set from here.
 */
@RestController
@RequestMapping("/api/staff/orders")
public class OrderStaffController {

    private final OrderService orders;

    public OrderStaffController(OrderService orders) {
        this.orders = orders;
    }

    /** OrderSummary has no cost fields, so the admin list is safe to share. */
    @GetMapping
    public OrderPage list(@RequestParam(required = false) String q,
                          @RequestParam(required = false) String status,
                          @RequestParam(required = false) String paymentStatus,
                          @RequestParam(required = false) Long createdBy,
                          @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                          @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                          @RequestParam(defaultValue = "false") boolean deletePending,
                          @RequestParam(defaultValue = "false") boolean newWebsite,
                          @RequestParam(defaultValue = "0") int page,
                          @RequestParam(defaultValue = "25") int size) {
        return orders.list(q, status, paymentStatus, null, createdBy, from, to, deletePending, newWebsite, page, size);
    }

    /** History of a phone number, shown while entering a new order. POST so the number stays out of URLs and logs. */
    @PostMapping("/phone-check")
    public OrderService.PhoneCheck phoneCheck(@RequestBody java.util.Map<String, String> body) {
        return orders.phoneCheck(body.getOrDefault("phone", ""));
    }

    /** Website orders nobody on the team has looked at yet: the badge on the orders link polls this. */
    @GetMapping("/new-website")
    public OrderService.NewWebsiteOrders newWebsite() { return orders.newWebsiteOrders(); }

    /** Delivery fee, CliQ alias, store WhatsApp, campaign names and staff names: no costs. */
    @GetMapping("/meta")
    public OrderMeta meta() { return orders.meta(); }

    @GetMapping("/variant-options")
    public List<VariantOption> variantOptions(@RequestParam(required = false) String q) {
        return orders.variantOptions(q);
    }

    @GetMapping("/{id}")
    public StaffOrderDetail get(@PathVariable Long id) { return StaffOrderDetail.of(orders.get(id)); }

    @PostMapping
    public StaffOrderDetail create(@Valid @RequestBody OrderRequest r, @AuthenticationPrincipal AuthUser me) {
        return StaffOrderDetail.of(orders.create(r, me));
    }

    @PutMapping("/{id}")
    public StaffOrderDetail update(@PathVariable Long id, @Valid @RequestBody OrderRequest r,
                                   @AuthenticationPrincipal AuthUser me) {
        return StaffOrderDetail.of(orders.update(id, r, me));
    }

    @PostMapping("/{id}/status")
    public StaffOrderDetail status(@PathVariable Long id, @Valid @RequestBody StatusRequest r,
                                   @AuthenticationPrincipal AuthUser me) {
        return StaffOrderDetail.of(orders.changeStatus(id, r, me));
    }

    @PostMapping("/{id}/payment")
    public StaffOrderDetail payment(@PathVariable Long id, @Valid @RequestBody PaymentRequest r,
                                    @AuthenticationPrincipal AuthUser me) {
        return StaffOrderDetail.of(orders.changePayment(id, r, me));
    }

    @PostMapping("/{id}/delivery")
    public StaffOrderDetail delivery(@PathVariable Long id, @Valid @RequestBody StaffDeliveryRequest r,
                                     @AuthenticationPrincipal AuthUser me) {
        return StaffOrderDetail.of(orders.changeDeliveryNotes(id, r.deliveryNotes(), me));
    }

    /** An employee's delete is filed for the admin to approve; {"deleted": false} tells the screen so. */
    @PostMapping("/{id}/delete")
    public Map<String, Boolean> delete(@PathVariable Long id, @Valid @RequestBody(required = false) DeleteRequest r,
                                       @AuthenticationPrincipal AuthUser me) {
        return Map.of("deleted", orders.delete(id, r == null ? null : r.reason(), me));
    }
}
