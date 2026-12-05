package com.store.finance;

import com.store.finance.FinanceDtos.*;
import com.store.security.AuthUser;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/** The cash box, expenses, salaries and purchases. Admin only (SecurityConfig guards /api/admin/**). */
@RestController
@RequestMapping("/api/admin/finance")
public class FinanceAdminController {

    private static final List<String> KINDS = List.of("OPENING", "DEPOSIT", "WITHDRAWAL", "EXPENSE", "SALARY", "PURCHASE");

    private final FinanceService finance;

    public FinanceAdminController(FinanceService finance) {
        this.finance = finance;
    }

    /** Balance now, plus money in and out over the range (missing from = first day of to's month). */
    @GetMapping("/summary")
    public Summary summary(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                           @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return finance.summary(from, to);
    }

    /** Every line that moved the box in the range, newest first. */
    @GetMapping("/movements")
    public List<Movement> movements(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                    @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return finance.movements(from, to);
    }

    @GetMapping("/entries")
    public List<Entry> entries(@RequestParam(required = false) String kind,
                               @RequestParam(required = false) Long employeeId,
                               @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                               @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        if (kind != null && !KINDS.contains(kind)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "نوع الحركة غير معروف");
        return finance.entries(kind, employeeId, from, to);
    }

    @PostMapping("/entries")
    public Entry create(@Valid @RequestBody EntryRequest r, @AuthenticationPrincipal AuthUser admin) {
        return finance.create(r, admin.id());
    }

    @PutMapping("/entries/{id}")
    public Entry update(@PathVariable Long id, @Valid @RequestBody EntryUpdate r, @AuthenticationPrincipal AuthUser admin) {
        return finance.update(id, r, admin.id());
    }

    @PostMapping("/entries/{id}/delete")
    public Map<String, Boolean> delete(@PathVariable Long id, @AuthenticationPrincipal AuthUser admin) {
        finance.delete(id, admin.id());
        return Map.of("deleted", true);
    }

    /** month = YYYY-MM; missing = this month. */
    @GetMapping("/salaries")
    public Payroll payroll(@RequestParam(required = false) String month) {
        return finance.payroll(month == null ? java.time.YearMonth.from(FinanceService.today()).toString() : month);
    }

    @PostMapping("/salaries")
    public Entry pay(@Valid @RequestBody SalaryRequest r, @AuthenticationPrincipal AuthUser admin) {
        return finance.paySalary(r, admin.id());
    }
}
