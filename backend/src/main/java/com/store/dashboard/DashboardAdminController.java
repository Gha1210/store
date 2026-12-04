package com.store.dashboard;

import com.store.dashboard.DashboardDtos.Dashboard;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

/** Admin only (SecurityConfig guards /api/admin/**): shows wholesale-based profit. */
@RestController
@RequestMapping("/api/admin")
public class DashboardAdminController {

    private final DashboardService dashboard;

    public DashboardAdminController(DashboardService dashboard) {
        this.dashboard = dashboard;
    }

    /** from/to are Amman calendar days, both included. Missing to = today; missing from = to. */
    @GetMapping("/dashboard")
    public Dashboard dashboard(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return dashboard.load(from, to);
    }
}
