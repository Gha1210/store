package com.store.staff;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

public final class StaffDtos {
    private StaffDtos() {}

    /** weekday follows JavaScript's Date.getDay(): 0 = Sunday ... 6 = Saturday. */
    public record Shift(@NotNull @Min(0) @Max(6) Integer weekday, @NotNull LocalTime startTime, @NotNull LocalTime endTime) {}

    public record Employee(Long id, String fullName, String phone, String status, LocalDate hiredAt, String notes,
                           BigDecimal salary, Instant createdAt, List<Shift> schedule, long ordersCreated, LeaveDto currentLeave) {}

    public record EmployeeCreate(@NotBlank @Size(max = 120) String fullName,
                                 @NotBlank @Size(max = 20) String phone,
                                 @NotBlank @Size(min = 8, max = 72) String password,
                                 LocalDate hiredAt,
                                 @DecimalMin("0.00") @Digits(integer = 8, fraction = 2) BigDecimal salary,
                                 @Size(max = 1000) String notes) {}

    public record EmployeeUpdate(@NotBlank @Size(max = 120) String fullName,
                                 @NotBlank @Size(max = 20) String phone,
                                 LocalDate hiredAt,
                                 @DecimalMin("0.00") @Digits(integer = 8, fraction = 2) BigDecimal salary,
                                 @Size(max = 1000) String notes) {}

    public record StatusChange(@NotBlank String status) {}

    public record PasswordReset(@NotBlank @Size(min = 8, max = 72) String password) {}

    public record Schedule(@NotNull @Size(max = 7) @Valid List<Shift> shifts) {}

    public record LeaveDto(Long id, Long employeeId, String employeeName, LocalDate fromDate, LocalDate toDate, int days,
                           String reason, String status, String decidedByName, String decisionNote,
                           Instant createdAt, Instant decidedAt) {}

    /** Admin records leave directly (approved straight away), e.g. sick days phoned in. */
    public record LeaveCreate(@NotNull LocalDate fromDate, @NotNull LocalDate toDate, @Size(max = 500) String reason) {}

    // ---- the employee's own area (/api/staff) ----

    public record StaffNote(Long id, String body, String authorName, Instant createdAt) {}

    /** Orders waiting on the team, plus how many this employee entered today. Counts only, no money. */
    public record Workload(long pendingPayment, long preparing, long shipped, long myOrdersToday) {}

    public record StaffHome(String fullName, int todayWeekday, Shift todayShift, List<Shift> schedule,
                            LeaveDto currentLeave, List<StaffNote> notes, Workload workload) {}

    public record LeaveDecision(@NotNull Boolean approve, @Size(max = 500) String note) {}
}
