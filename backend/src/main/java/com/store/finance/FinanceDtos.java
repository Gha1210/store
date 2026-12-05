package com.store.finance;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** The cash box and the accounting screens. Money is JOD, rounded to 2 decimals. Admin only. */
public final class FinanceDtos {
    private FinanceDtos() {}

    /**
     * Money in and out over a range. Every figure is positive; net = in - out.
     * in: opening + deposits + ordersIn.  out: withdrawals + purchases + ads + salaries + expenses.
     */
    public record Flow(BigDecimal opening, BigDecimal deposits, BigDecimal ordersIn,
                       BigDecimal withdrawals, BigDecimal purchases, BigDecimal ads, BigDecimal salaries,
                       BigDecimal expenses, BigDecimal totalIn, BigDecimal totalOut, BigDecimal net,
                       long settledOrders, long missingDeliveryCost) {}

    /** balance = everything up to today. period = the chosen range only. */
    public record Summary(LocalDate from, LocalDate to, BigDecimal balance, Flow period,
                          List<CategoryTotal> expensesByCategory) {}

    public record CategoryTotal(String category, BigDecimal amount, long count) {}

    /** One stored cash_entries row, with the names it points to. */
    public record Entry(Long id, String kind, BigDecimal amount, LocalDate date, String category, String note,
                        Long employeeId, String employeeName, LocalDate salaryMonth,
                        Long variantId, Long productId, String productName, String color, String size,
                        Integer qty, BigDecimal unitCost, String createdByName, Instant createdAt) {}

    /**
     * One line of the cash box statement: a stored entry, a settled order, or a campaign's spend in the range.
     * amount is signed (+ in, - out).
     */
    public record Movement(String type, LocalDate date, BigDecimal amount, String title, String detail,
                           Long entryId, Long orderId, Long campaignId, Long productId, Long employeeId) {}

    public record EntryRequest(@NotNull @Pattern(regexp = "OPENING|DEPOSIT|WITHDRAWAL|EXPENSE") String kind,
                               @NotNull @DecimalMin("0.01") @Digits(integer = 8, fraction = 2) BigDecimal amount,
                               @NotNull LocalDate date,
                               @Size(max = 40) String category,
                               @Size(max = 500) String note) {}

    public record EntryUpdate(@NotNull @DecimalMin("0.01") @Digits(integer = 8, fraction = 2) BigDecimal amount,
                              @NotNull LocalDate date,
                              @Size(max = 40) String category,
                              @Size(max = 500) String note) {}

    /** month is YYYY-MM. */
    public record SalaryRequest(@NotNull Long employeeId,
                                @NotBlank @Pattern(regexp = "\\d{4}-\\d{2}") String month,
                                @NotNull @DecimalMin("0.01") @Digits(integer = 8, fraction = 2) BigDecimal amount,
                                LocalDate date,
                                @Size(max = 500) String note) {}

    /** One employee in the month's payroll; paid is null until the salary is paid. */
    public record SalaryRow(Long employeeId, String fullName, String status, boolean deleted,
                            BigDecimal salary, Entry paid) {}

    public record Payroll(String month, List<SalaryRow> rows, BigDecimal totalDue, BigDecimal totalPaid) {}
}
