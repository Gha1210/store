package com.store.shop;

import com.store.auth.AuthController.LoginResponse;
import com.store.security.AuthUser;
import com.store.shop.ShopDtos.*;
import com.store.user.Role;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/**
 * The public storefront: no login needed. A signed-in customer's token is still read, so an order placed
 * while signed in shows up under their "my orders".
 */
@RestController
@RequestMapping("/api/public")
public class ShopController {

    private final ShopService shop;

    public ShopController(ShopService shop) {
        this.shop = shop;
    }

    @GetMapping("/meta")
    public ShopMeta meta() {
        return shop.meta();
    }

    @GetMapping("/categories")
    public List<ShopCategory> categories() {
        return shop.categories();
    }

    @GetMapping("/products")
    public ProductPage products(@RequestParam(required = false) String category,
                                @RequestParam(required = false) String q,
                                @RequestParam(required = false) String sort,
                                @RequestParam(defaultValue = "0") int page,
                                @RequestParam(defaultValue = "24") int size) {
        return shop.products(category, q, sort, page, size);
    }

    @GetMapping("/products/{id}")
    public ProductView product(@PathVariable Long id) {
        return shop.product(id);
    }

    @PostMapping("/orders")
    public ShopOrder checkout(@Valid @RequestBody CheckoutRequest r, @AuthenticationPrincipal AuthUser user) {
        Long customerId = user != null && user.role() == Role.CUSTOMER ? user.id() : null;
        return shop.checkout(r, customerId);
    }

    /** POST, not GET, so the phone number never lands in a URL or a server log. */
    @PostMapping("/orders/track")
    public ShopOrder track(@Valid @RequestBody TrackRequest r) {
        return shop.track(r);
    }

    @PostMapping("/register")
    public LoginResponse register(@Valid @RequestBody RegisterRequest r) {
        return shop.register(r);
    }
}
