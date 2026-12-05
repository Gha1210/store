package com.store.dashboard;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** Admin dashboard numbers. Money is JOD, already rounded to 2 decimals. */
public final class DashboardDtos {
    private DashboardDtos() {}

    public record Dashboard(
        LocalDate from,
        LocalDate to,
        BigDecimal cashBalance,      // the cash box right now (see FinanceService)
        Profit profit,
        OrderCounts orders,
        List<StatusCount> statuses,
        Pipeline pipeline,
        List<TopModel> topModels,
        List<LowStockRow> lowStock,
        long lowStockTotal) {}

    /**
     * Orders that reached their final state (DELIVERED / RETURNED / REFUSED) inside the range.
     * netProfit = itemsMargin + deliveryFees - deliveryCosts - adCost - salaries - expenses.
     */
    public record Profit(
        BigDecimal sales,            // sale value of pieces in delivered orders
        BigDecimal itemsMargin,      // Σ (sale - wholesale) × qty, delivered only
        BigDecimal deliveryFees,     // fee charged on delivered + returned + refused
        BigDecimal deliveryCosts,    // courier cost on the same orders
        BigDecimal adCost,           // campaign spend per day (daily budget, or whole budget spread over its days)
        BigDecimal salaries,         // salaries paid inside the range
        BigDecimal expenses,         // other expenses paid inside the range (rent, packaging, ...)
        BigDecimal netProfit,
        long piecesSold,
        long delivered,
        long returned,
        long refused,
        long missingDeliveryCost,    // settled orders with no courier cost entered yet
        long activeCampaigns) {}

    /** Orders created inside the range, by their current status. */
    public record OrderCounts(long created, long cancelled, long open, long settled) {}

    /** Orders created inside the range, counted by their current status (all seven, zeros included). */
    public record StatusCount(String status, long count) {}

    /** Right now, regardless of the range: what still needs someone to act on it. */
    public record Pipeline(long pendingPayment, long preparing, long shipped, long pendingDeletes) {}

    public record TopModel(long productId, String name, long qty, BigDecimal margin) {}

    public record LowStockRow(long variantId, long productId, String productName,
                              String color, String size, int stockQty, int threshold) {}
}
