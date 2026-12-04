package com.store.staff;

import com.store.security.AuthUser;
import com.store.staff.StaffDtos.*;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** Employees, their weekly schedule and leave. Admin only (/api/admin/**). */
@RestController
@RequestMapping("/api/admin")
public class StaffAdminController {

    private final StaffService staff;

    public StaffAdminController(StaffService staff) {
        this.staff = staff;
    }

    @GetMapping("/employees")
    public List<Employee> list() { return staff.list(); }

    @GetMapping("/employees/{id}")
    public Employee get(@PathVariable Long id) { return staff.get(id); }

    @PostMapping("/employees")
    public Employee create(@Valid @RequestBody EmployeeCreate r, @AuthenticationPrincipal AuthUser admin) {
        return staff.create(r, admin);
    }

    @PutMapping("/employees/{id}")
    public Employee update(@PathVariable Long id, @Valid @RequestBody EmployeeUpdate r, @AuthenticationPrincipal AuthUser admin) {
        return staff.update(id, r, admin);
    }

    @PostMapping("/employees/{id}/status")
    public Employee status(@PathVariable Long id, @Valid @RequestBody StatusChange r, @AuthenticationPrincipal AuthUser admin) {
        return staff.setStatus(id, r.status(), admin);
    }

    @PostMapping("/employees/{id}/password")
    public Map<String, Boolean> password(@PathVariable Long id, @Valid @RequestBody PasswordReset r,
                                         @AuthenticationPrincipal AuthUser admin) {
        staff.resetPassword(id, r.password(), admin);
        return Map.of("ok", true);
    }

    @PostMapping("/employees/{id}/delete")
    public Map<String, Boolean> delete(@PathVariable Long id, @AuthenticationPrincipal AuthUser admin) {
        staff.delete(id, admin);
        return Map.of("deleted", true);
    }

    @PutMapping("/employees/{id}/schedule")
    public Employee schedule(@PathVariable Long id, @Valid @RequestBody Schedule r, @AuthenticationPrincipal AuthUser admin) {
        return staff.setSchedule(id, r.shifts(), admin);
    }

    @PostMapping("/employees/{id}/leave")
    public LeaveDto addLeave(@PathVariable Long id, @Valid @RequestBody LeaveCreate r, @AuthenticationPrincipal AuthUser admin) {
        return staff.addLeave(id, r, admin);
    }

    @GetMapping("/leave")
    public List<LeaveDto> leave(@RequestParam(required = false) String status,
                                @RequestParam(required = false) Long employeeId) {
        return staff.leave(status, employeeId);
    }

    @PostMapping("/leave/{id}/decision")
    public LeaveDto decide(@PathVariable Long id, @Valid @RequestBody LeaveDecision r, @AuthenticationPrincipal AuthUser admin) {
        return staff.decide(id, r, admin);
    }

    @PostMapping("/leave/{id}/delete")
    public Map<String, Boolean> deleteLeave(@PathVariable Long id, @AuthenticationPrincipal AuthUser admin) {
        staff.deleteLeave(id, admin);
        return Map.of("deleted", true);
    }
}
