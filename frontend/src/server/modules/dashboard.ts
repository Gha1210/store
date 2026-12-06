import { api } from "../router";
import { one, query, value } from "../db";
import { bad } from "../http";
import { daysBetween, round2, todayAmman } from "../util";
import { CAMPAIGN_DAYS, balance, money, overlapDays, salariesAndExpenses } from "./finance";
import { ORDER_STATUSES } from "./orders";

/**
 * Dashboard figures for a range of Amman calendar days (both ends included). Rules agreed with the owner:
 * - An order's profit belongs to the day it reached its final state (DELIVERED, RETURNED or REFUSED).
 *   A DELIVERED order later RETURNED moves to the return day and only counts its fee against the courier cost.
 * - A campaign costs its daily budget per day, or its whole budget spread evenly over its days.
 * - Salaries and other expenses come off the profit on the day they were paid.
 */

const MAX_DAYS = 366 * 3;

/** Orders whose current final status was reached inside [from, to] (Amman days). */
const SETTLED = `
  WITH settled AS (
      SELECT o.id, o.status, o.delivery_fee, o.delivery_cost
      FROM orders o
      WHERE o.deleted_at IS NULL
        AND o.status IN ('DELIVERED', 'RETURNED', 'REFUSED')
        AND COALESCE((SELECT MAX(h.changed_at) FROM order_status_history h
                      WHERE h.order_id = o.id AND h.to_status = o.status), o.updated_at)
            >= CONVERT_TZ(CAST(:from AS DATETIME), '+03:00', '+00:00')
        AND COALESCE((SELECT MAX(h.changed_at) FROM order_status_history h
                      WHERE h.order_id = o.id AND h.to_status = o.status), o.updated_at)
            < CONVERT_TZ(CAST(:to AS DATETIME) + INTERVAL 1 DAY, '+03:00', '+00:00')
  )`;

const CREATED_IN_RANGE = `
  created_at >= CONVERT_TZ(CAST(:from AS DATETIME), '+03:00', '+00:00')
  AND created_at < CONVERT_TZ(CAST(:to AS DATETIME) + INTERVAL 1 DAY, '+03:00', '+00:00')`;

async function profit(p: { from: string; to: string; today: string }) {
  const s = (await one<any>(
    `${SETTLED}
     SELECT COUNT(CASE WHEN status = 'DELIVERED' THEN 1 END) AS delivered,
            COUNT(CASE WHEN status = 'RETURNED' THEN 1 END)  AS returned,
            COUNT(CASE WHEN status = 'REFUSED' THEN 1 END)   AS refused,
            COALESCE(SUM(delivery_fee), 0)               AS fees,
            COALESCE(SUM(delivery_cost), 0)              AS costs,
            COUNT(CASE WHEN delivery_cost IS NULL THEN 1 END) AS missing
     FROM settled`, p,
  ))!;
  const it = (await one<any>(
    `${SETTLED}
     SELECT COALESCE(SUM(i.unit_sale_price * i.qty), 0)                          AS sales,
            COALESCE(SUM((i.unit_sale_price - i.unit_wholesale_price) * i.qty), 0) AS margin,
            COALESCE(SUM(i.qty), 0)                                              AS pieces
     FROM order_items i
     JOIN settled s ON s.id = i.order_id AND s.status = 'DELIVERED'`, p,
  ))!;
  // Each campaign's cost per day × the days it overlaps the range. Open campaigns run until today.
  const days = overlapDays("CAST(:from AS DATE)", "CAST(:to AS DATE)");
  const ads = (await one<any>(
    `WITH ${CAMPAIGN_DAYS} SELECT ROUND(COALESCE(SUM(d.rate * ${days}), 0), 2) AS cost,
            COUNT(CASE WHEN ${days} > 0 THEN 1 END) AS campaigns FROM campaign_days d`, p,
  ))!;
  const [salaries, expenses] = await salariesAndExpenses(p.from, p.to);
  const adCost = money(ads.cost);
  const net = Number(it.margin) + Number(s.fees) - Number(s.costs) - adCost - salaries - expenses;
  return {
    sales: money(it.sales), itemsMargin: money(it.margin), deliveryFees: money(s.fees), deliveryCosts: money(s.costs),
    adCost, salaries, expenses, netProfit: round2(net), piecesSold: Number(it.pieces), delivered: Number(s.delivered),
    returned: Number(s.returned), refused: Number(s.refused), missingDeliveryCost: Number(s.missing),
    activeCampaigns: Number(ads.campaigns),
  };
}

async function load(fromQ: string | null, toQ: string | null) {
  const today = todayAmman();
  const to = toQ ?? today;
  const from = fromQ ?? to;
  if (from > to) throw bad("تاريخ البداية بعد تاريخ النهاية");
  if (daysBetween(from, to) > MAX_DAYS) throw bad("المدة طويلة جداً، اختر ثلاث سنوات أو أقل");
  const p = { from, to, today };
  const counts = (await one<any>(
    `SELECT COUNT(*) AS created,
            COUNT(CASE WHEN status = 'CANCELLED' THEN 1 END) AS cancelled,
            COUNT(CASE WHEN status IN ('PENDING_PAYMENT', 'PREPARING', 'SHIPPED') THEN 1 END) AS open,
            COUNT(CASE WHEN status IN ('DELIVERED', 'RETURNED', 'REFUSED') THEN 1 END) AS settled
     FROM orders WHERE deleted_at IS NULL AND ${CREATED_IN_RANGE}`, p,
  ))!;
  const byStatus: Record<string, number> = {};
  for (const r of await query<any>(
    `SELECT status, COUNT(*) AS n FROM orders WHERE deleted_at IS NULL AND ${CREATED_IN_RANGE} GROUP BY status`, p,
  )) byStatus[r.status] = Number(r.n);
  const pipe = (await one<any>(
    `SELECT COUNT(CASE WHEN status = 'PENDING_PAYMENT' THEN 1 END) AS pending_payment,
            COUNT(CASE WHEN status = 'PREPARING' THEN 1 END)       AS preparing,
            COUNT(CASE WHEN status = 'SHIPPED' THEN 1 END)         AS shipped,
            (SELECT COUNT(*) FROM approval_requests a JOIN orders d ON d.id = a.order_id
             WHERE a.type = 'DELETE_ORDER' AND a.status = 'PENDING' AND d.deleted_at IS NULL) AS pending_deletes
     FROM orders WHERE deleted_at IS NULL`,
  ))!;
  const topModels = (await query<any>(
    `${SETTLED}
     SELECT pr.id, pr.name, SUM(i.qty) AS qty,
            SUM((i.unit_sale_price - i.unit_wholesale_price) * i.qty) AS margin
     FROM order_items i
     JOIN settled s ON s.id = i.order_id AND s.status = 'DELIVERED'
     JOIN product_variants v ON v.id = i.variant_id
     JOIN products pr ON pr.id = v.product_id
     GROUP BY pr.id, pr.name
     ORDER BY qty DESC, margin DESC
     LIMIT 8`, p,
  )).map((r) => ({ productId: r.id, name: r.name, qty: Number(r.qty), margin: money(r.margin) }));
  /** Same rule as the inventory page's "low only" filter. */
  const lowStock = (await query<any>(
    `SELECT v.id, p.id AS product_id, p.name, v.color, v.size, v.stock_qty, v.low_stock_threshold
     FROM product_variants v
     JOIN products p ON p.id = v.product_id AND p.deleted_at IS NULL
     WHERE v.stock_qty <= v.low_stock_threshold
     ORDER BY v.stock_qty, p.name, v.color, v.size
     LIMIT 8`,
  )).map((r) => ({
    variantId: r.id, productId: r.product_id, productName: r.name, color: r.color, size: r.size,
    stockQty: r.stock_qty, threshold: r.low_stock_threshold,
  }));
  const lowStockTotal = Number(await value(
    `SELECT COUNT(*) FROM product_variants v
     JOIN products p ON p.id = v.product_id AND p.deleted_at IS NULL
     WHERE v.stock_qty <= v.low_stock_threshold`,
  ));
  return {
    from, to, cashBalance: await balance(), profit: await profit(p),
    orders: {
      created: Number(counts.created), cancelled: Number(counts.cancelled), open: Number(counts.open),
      settled: Number(counts.settled),
    },
    statuses: ORDER_STATUSES.map((st) => ({ status: st, count: byStatus[st] ?? 0 })),
    pipeline: {
      pendingPayment: Number(pipe.pending_payment), preparing: Number(pipe.preparing), shipped: Number(pipe.shipped),
      pendingDeletes: Number(pipe.pending_deletes),
    },
    topModels, lowStock, lowStockTotal,
  };
}

/** from/to are Amman calendar days, both included. Missing to = today; missing from = to. */
api.get("/api/admin/dashboard", async (c) => load(c.qDate("from"), c.qDate("to")));
