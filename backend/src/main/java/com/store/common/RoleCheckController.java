package com.store.common;

import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Temporary endpoints to test role rules. Delete once real admin/staff APIs exist. */
@RestController
public class RoleCheckController {

    @GetMapping("/api/admin/ping")
    public Map<String, Object> adminPing() { return Map.of("ok", true, "area", "admin"); }

    @GetMapping("/api/staff/ping")
    public Map<String, Object> staffPing() { return Map.of("ok", true, "area", "staff"); }
}
