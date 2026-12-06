package com.store.settings;

import com.store.common.AuditLog;
import com.store.security.AuthUser;
import com.store.user.Phones;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * Store settings kept in app_settings. A change to the delivery fee only affects orders created afterwards:
 * every order keeps the fee it was created with.
 */
@RestController
@RequestMapping("/api/admin/settings")
public class SettingsAdminController {

    public record Settings(BigDecimal deliveryFee, String cliqAlias, String storeWhatsapp, int maxOpenOrders) {}

    public record SettingsRequest(@NotNull @DecimalMin("0.00") @DecimalMax("999.99") @Digits(integer = 3, fraction = 2)
                                  BigDecimal deliveryFee,
                                  @Size(max = 60) String cliqAlias,
                                  @Size(max = 20) String storeWhatsapp,
                                  /** website orders one phone may have open at once; 0 = no limit, null = unchanged */
                                  @Min(0) @Max(50) Integer maxOpenOrders) {}

    private final NamedParameterJdbcTemplate jdbc;
    private final AuditLog audit;

    public SettingsAdminController(NamedParameterJdbcTemplate jdbc, AuditLog audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    @GetMapping
    public Settings get() {
        Map<String, String> s = new HashMap<>();
        jdbc.query("SELECT key, value FROM app_settings", rs -> { s.put(rs.getString(1), rs.getString(2)); });
        BigDecimal fee;
        try {
            fee = new BigDecimal(s.getOrDefault("delivery_fee", "0").trim()).setScale(2);
        } catch (RuntimeException e) {
            fee = BigDecimal.ZERO.setScale(2);
        }
        int maxOpen;
        try {
            maxOpen = Math.max(0, Integer.parseInt(s.getOrDefault("max_open_orders", "0").trim()));
        } catch (RuntimeException e) {
            maxOpen = 0;
        }
        return new Settings(fee, s.getOrDefault("cliq_alias", ""), s.getOrDefault("store_whatsapp", ""), maxOpen);
    }

    @PutMapping
    @Transactional
    public Settings update(@Valid @RequestBody SettingsRequest r, @AuthenticationPrincipal AuthUser admin) {
        String whatsapp = r.storeWhatsapp() == null || r.storeWhatsapp().isBlank() ? "" : Phones.normalize(r.storeWhatsapp());
        if (!whatsapp.isEmpty() && !whatsapp.matches("07\\d{8}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "رقم واتساب المتجر يجب أن يكون بصيغة 07XXXXXXXX");
        }
        Settings before = get();
        put("delivery_fee", r.deliveryFee().setScale(2).toPlainString());
        put("cliq_alias", r.cliqAlias() == null ? "" : r.cliqAlias().trim());
        put("store_whatsapp", whatsapp);
        if (r.maxOpenOrders() != null) put("max_open_orders", r.maxOpenOrders().toString());
        Settings after = get();
        audit.record(admin.id(), "SETTINGS_UPDATED", "app_settings", null, Map.of("before", before, "after", after));
        return after;
    }

    private void put(String key, String value) {
        jdbc.update("""
            INSERT INTO app_settings (key, value) VALUES (:k, :v)
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
            """, new MapSqlParameterSource().addValue("k", key).addValue("v", value));
    }
}
