package com.store.shop;

import com.store.security.AuthUser;
import com.store.shop.ShopDtos.*;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/**
 * A signed-in customer's own account. "My orders" lists only website orders placed while signed in:
 * without phone verification, anyone could open an account with someone else's number, so orders are
 * never attached to an account by phone alone.
 */
@RestController
@RequestMapping("/api/customer")
public class CustomerController {

    private final ShopService shop;

    public CustomerController(ShopService shop) {
        this.shop = shop;
    }

    @GetMapping("/me")
    public Profile me(@AuthenticationPrincipal AuthUser user) {
        return shop.profile(user.id());
    }

    @PutMapping("/me")
    public Profile update(@Valid @RequestBody ProfileRequest r, @AuthenticationPrincipal AuthUser user) {
        return shop.updateProfile(user.id(), r);
    }

    @GetMapping("/orders")
    public List<ShopOrderSummary> orders(@AuthenticationPrincipal AuthUser user) {
        return shop.myOrders(user.id());
    }

    @GetMapping("/orders/{orderNo}")
    public ShopOrder order(@PathVariable String orderNo, @AuthenticationPrincipal AuthUser user) {
        return shop.myOrder(user.id(), orderNo);
    }
}
