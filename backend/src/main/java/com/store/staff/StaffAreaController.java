package com.store.staff;

import com.store.order.OrderDtos.ApprovalDto;
import com.store.order.OrderService;
import com.store.security.AuthUser;
import com.store.staff.StaffDtos.*;
import com.store.user.Role;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * The logged-in employee's own things: home screen, schedule, leave requests and delete requests.
 * Employees only: an admin has no schedule and decides leave instead of asking for it.
 */
@RestController
@RequestMapping("/api/staff")
public class StaffAreaController {

    private final StaffService staff;
    private final OrderService orders;

    public StaffAreaController(StaffService staff, OrderService orders) {
        this.staff = staff;
        this.orders = orders;
    }

    @GetMapping("/home")
    public StaffHome home(@AuthenticationPrincipal AuthUser me) {
        return staff.home(employee(me));
    }

    @GetMapping("/leave")
    public List<LeaveDto> leave(@AuthenticationPrincipal AuthUser me) {
        return staff.myLeave(employee(me));
    }

    @PostMapping("/leave")
    public LeaveDto requestLeave(@Valid @RequestBody LeaveCreate r, @AuthenticationPrincipal AuthUser me) {
        return staff.requestLeave(employee(me), r);
    }

    @PostMapping("/leave/{id}/cancel")
    public Map<String, Boolean> cancelLeave(@PathVariable Long id, @AuthenticationPrincipal AuthUser me) {
        staff.cancelLeave(employee(me), id);
        return Map.of("deleted", true);
    }

    /** Delete requests this employee filed, with the admin's decision and note. */
    @GetMapping("/requests")
    public List<ApprovalDto> requests(@AuthenticationPrincipal AuthUser me) {
        return orders.requestsBy(employee(me));
    }

    private static Long employee(AuthUser me) {
        if (me.role() != Role.EMPLOYEE) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "هذه الصفحة لحسابات الموظفين");
        }
        return me.id();
    }
}
