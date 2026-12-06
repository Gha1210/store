package com.store.finance;

import com.store.common.Sql;

/**
 * SQL pieces shared by the dashboard, the cash box and the campaigns list, so profit and cash always agree.
 * They expect the named parameter :today (an Amman calendar day).
 */
public final class MoneySql {
    private MoneySql() {}

    /** When order `o` reached its current status (used for DELIVERED / RETURNED / REFUSED). */
    public static final String SETTLED_AT = """
        COALESCE((SELECT MAX(h.changed_at) FROM order_status_history h
                  WHERE h.order_id = o.id AND h.to_status = o.status), o.updated_at)""";

    /** Cash a settled order `o` brought in: the full total when delivered, only the fee when returned or refused. */
    public static final String ORDER_CASH =
        "(CASE WHEN o.status = 'DELIVERED' THEN o.grand_total ELSE o.delivery_fee END - COALESCE(o.delivery_cost, 0))";

    /** Midnight in Amman at the start of an Amman day given as a named DATE parameter. */
    public static String dayStart(String param) {
        return "CONVERT_TZ(CAST(:" + param + " AS DATETIME), " + Sql.AMMAN_OFFSET + ", '+00:00')";
    }

    /** Midnight in Amman at the end of an Amman day given as a named DATE parameter. */
    public static String dayEnd(String param) {
        return "CONVERT_TZ(CAST(:" + param + " AS DATETIME) + INTERVAL 1 DAY, " + Sql.AMMAN_OFFSET + ", '+00:00')";
    }

    /**
     * One row per campaign with its last day and its cost per day.
     * DAILY: the daily budget for every day it runs. TOTAL: the cost spread evenly over its days.
     * A campaign with no end date runs until :today.
     */
    public static final String CAMPAIGN_DAYS = """
        campaign_days AS (
            SELECT c.id, c.name, c.platform, c.start_date,
                   GREATEST(COALESCE(c.end_date, CAST(:today AS DATE)), c.start_date) AS last_day,
                   CASE WHEN c.budget_type = 'DAILY' THEN COALESCE(c.daily_budget, 0)
                        ELSE c.cost / (DATEDIFF(GREATEST(COALESCE(c.end_date, CAST(:today AS DATE)), c.start_date),
                                                c.start_date) + 1)
                   END AS rate
            FROM ad_campaigns c
        )""";

    /** Days of campaign_days row `d` inside [a, b] (SQL date expressions), never negative. */
    public static String overlapDays(String a, String b) {
        return "GREATEST(0, DATEDIFF(LEAST(d.last_day, " + b + "), GREATEST(d.start_date, " + a + ")) + 1)";
    }
}
