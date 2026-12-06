import { api } from "../router";
import { insert, one, query, update, value } from "../db";
import { bad, conflict, notFound } from "../http";
import { parse, S } from "../validate";
import { audit, bool, daysBetween, likeContains, round2, todayAmman } from "../util";
import { CAMPAIGN_DAYS, money } from "./finance";

// =====================================================================
// ad campaigns (Facebook / Instagram), entered by hand
// =====================================================================

/**
 * budgetType DAILY: dailyBudget is spent every day it runs (open-ended allowed).
 * budgetType TOTAL: cost is the whole campaign's budget, spread over its days; it needs an end date.
 * totalCost is null for a daily campaign with no end date. spentToDate counts days up to today.
 */
const CAMPAIGN_SELECT = `WITH ${CAMPAIGN_DAYS}
  SELECT c.*,
         ROUND((SELECT d.rate * GREATEST(0, DATEDIFF(LEAST(d.last_day, CAST(:today AS DATE)), d.start_date) + 1)
          FROM campaign_days d WHERE d.id = c.id), 2) AS spent,
         COUNT(o.id) AS orders,
         COUNT(CASE WHEN o.status = 'DELIVERED' THEN o.id END) AS delivered,
         COALESCE((SELECT SUM((i.unit_sale_price - i.unit_wholesale_price) * i.qty)
                   FROM order_items i JOIN orders d ON d.id = i.order_id
                   WHERE d.ad_campaign_id = c.id AND d.status = 'DELIVERED' AND d.deleted_at IS NULL), 0) AS margin
  FROM ad_campaigns c
  LEFT JOIN orders o ON o.ad_campaign_id = c.id AND o.deleted_at IS NULL`;

function campaignRow(r: any) {
  const orders = Number(r.orders);
  const daily = r.budget_type === "DAILY";
  const start: string = r.start_date, end: string | null = r.end_date;
  const spent = money(r.spent);
  return {
    id: r.id, platform: r.platform, name: r.name, budgetType: r.budget_type, dailyBudget: r.daily_budget,
    startDate: start, endDate: end, days: end == null ? null : daysBetween(start, end) + 1,
    totalCost: daily && end == null ? null : money(r.cost), spentToDate: spent,
    messagesCount: r.messages_count, commentsCount: r.comments_count, createdAt: r.created_at,
    orders, delivered: Number(r.delivered), deliveredMargin: money(r.margin),
    costPerOrder: orders === 0 ? null : round2(spent / orders),
  };
}

async function campaign(id: number) {
  const r = await one<any>(`${CAMPAIGN_SELECT} WHERE c.id = :id GROUP BY c.id`, { today: todayAmman(), id });
  if (!r) throw notFound("الحملة غير موجودة");
  return campaignRow(r);
}

const CAMPAIGN_REQUEST = {
  platform: S.str({ notNull: true, pattern: /^(FACEBOOK|INSTAGRAM)$/ }),
  name: S.str({ notBlank: true, size: [0, 160] as [number, number] }),
  budgetType: S.str({ pattern: /^(DAILY|TOTAL)$/ }),
  startDate: S.date({ notNull: true }),
  endDate: S.date(),
  cost: S.dec({ decMin: 0, digits: [8, 2] }),
  dailyBudget: S.dec({ decMin: 0, digits: [8, 2] }),
  messagesCount: S.int({ min: 0, max: 10_000_000 }),
  commentsCount: S.int({ min: 0, max: 10_000_000 }),
};

const budgetType = (r: any): string => r.budgetType ?? "TOTAL";

/** What gets stored in `cost`: the whole budget. A daily campaign with no end date stores 0 (worked out live). */
function cost(r: any): number | null {
  if (budgetType(r) !== "DAILY") return r.cost;
  if (r.endDate == null) return 0;
  return round2(r.dailyBudget * (daysBetween(r.startDate, r.endDate) + 1));
}

function checkCampaign(r: any) {
  if (r.endDate != null && r.endDate < r.startDate) throw bad("تاريخ نهاية الحملة قبل بدايتها");
  if (budgetType(r) === "DAILY") {
    if (r.dailyBudget == null) throw bad("أدخل الميزانية اليومية");
  } else {
    if (r.cost == null) throw bad("أدخل ميزانية الحملة كاملة");
    if (r.endDate == null) throw bad("ميزانية الحملة كاملة تحتاج تاريخ نهاية. للحملة المفتوحة اختر ميزانية يومية.");
  }
}

function campaignParams(r: any) {
  const daily = budgetType(r) === "DAILY";
  return {
    p: r.platform, n: r.name.trim(), bt: budgetType(r), db: daily ? r.dailyBudget : null,
    s: r.startDate, e: r.endDate ?? null, c: cost(r), m: r.messagesCount ?? 0, k: r.commentsCount ?? 0,
  };
}

api.get("/api/admin/campaigns", async () =>
  (await query<any>(`${CAMPAIGN_SELECT} GROUP BY c.id ORDER BY c.start_date DESC, c.id DESC`, { today: todayAmman() }))
    .map(campaignRow));

api.get("/api/admin/campaigns/{id}", async (c) => campaign(c.id()));

api.post("/api/admin/campaigns", async (c) => {
  const r = parse<any>(await c.body(), CAMPAIGN_REQUEST);
  checkCampaign(r);
  const id = await insert(
    `INSERT INTO ad_campaigns (platform, name, budget_type, daily_budget, start_date, end_date, cost,
                               messages_count, comments_count, created_by)
     VALUES (:p, :n, :bt, :db, :s, :e, :c, :m, :k, :u)`, { ...campaignParams(r), u: c.me.id },
  );
  await audit(c.me.id, "CAMPAIGN_CREATED", "ad_campaign", id, { name: r.name.trim() });
  return campaign(id);
});

api.put("/api/admin/campaigns/{id}", async (c) => {
  const id = c.id();
  const r = parse<any>(await c.body(), CAMPAIGN_REQUEST);
  await campaign(id);
  checkCampaign(r);
  await update(
    `UPDATE ad_campaigns SET platform = :p, name = :n, budget_type = :bt, daily_budget = :db,
            start_date = :s, end_date = :e, cost = :c, messages_count = :m, comments_count = :k
     WHERE id = :id`, { ...campaignParams(r), id },
  );
  await audit(c.me.id, "CAMPAIGN_UPDATED", "ad_campaign", id, { name: r.name.trim(), budgetType: budgetType(r), cost: cost(r) });
  return campaign(id);
});

/** Only a campaign with no orders can be deleted; otherwise those orders would lose their attribution. */
api.post("/api/admin/campaigns/{id}/delete", async (c) => {
  const id = c.id();
  const cam = await campaign(id);
  const linked = Number(await value("SELECT COUNT(*) FROM orders WHERE ad_campaign_id = :id", { id }));
  if (linked > 0) {
    throw conflict("لا يمكن حذف حملة مرتبطة بطلبات (" + linked + "). عدّل التكلفة أو تاريخ النهاية بدلاً من ذلك.");
  }
  await update("DELETE FROM ad_campaigns WHERE id = :id", { id });
  await audit(c.me.id, "CAMPAIGN_DELETED", "ad_campaign", id, { name: cam.name, spent: cam.spentToDate });
  return { deleted: true };
});

// =====================================================================
// activity: "who did what", one read-only feed built from every history the store keeps
// =====================================================================

const GROUPS = ["orders", "stock", "money", "team", "customers", "settings"];

const FEED = `
  WITH raw AS (
      SELECT CONCAT('a', a.id) AS \`key\`, a.created_at AS at, a.actor_id, a.action, a.entity, a.entity_id,
             CONVERT(a.details USING utf8mb4) COLLATE utf8mb4_unicode_ci AS details
      FROM audit_logs a
      UNION ALL
      SELECT CONCAT('h', h.id), h.changed_at, h.changed_by,
             CASE WHEN h.from_status IS NULL THEN 'ORDER_CREATED' ELSE 'ORDER_STATUS' END, 'order', h.order_id,
             CONVERT(JSON_OBJECT('from', h.from_status, 'to', h.to_status, 'note', h.note) USING utf8mb4) COLLATE utf8mb4_unicode_ci
      FROM order_status_history h
      UNION ALL
      SELECT CONCAT('m', m.id), m.created_at, m.created_by,
             CASE m.reason WHEN 'RESTOCK' THEN 'STOCK_RESTOCK' ELSE 'STOCK_ADJUST' END, 'product', v.product_id,
             CONVERT(JSON_OBJECT('color', v.color, 'size', v.size, 'delta', m.delta, 'note', m.note) USING utf8mb4) COLLATE utf8mb4_unicode_ci
      FROM stock_movements m JOIN product_variants v ON v.id = m.variant_id
      WHERE m.reason IN ('RESTOCK', 'MANUAL_ADJUST')
      UNION ALL
      SELECT CONCAT('r', r.id), r.created_at, r.requested_by, 'DELETE_REQUESTED', 'order', r.order_id,
             CONVERT(JSON_OBJECT('reason', r.reason) USING utf8mb4) COLLATE utf8mb4_unicode_ci
      FROM approval_requests r
  ), feed AS (
      SELECT raw.*,
             CASE
               WHEN action LIKE 'ORDER\\_%' OR action LIKE 'APPROVAL\\_%' OR action = 'DELETE_REQUESTED' THEN 'orders'
               WHEN action LIKE 'PRODUCT\\_%' OR action LIKE 'VARIANT\\_%' OR action LIKE 'STOCK\\_%' THEN 'stock'
               WHEN action LIKE 'CASH\\_%' OR action = 'SALARY_PAID' OR action LIKE 'CAMPAIGN\\_%' THEN 'money'
               WHEN action LIKE 'EMPLOYEE\\_%' OR action LIKE 'LEAVE\\_%' OR action LIKE 'ADMIN\\_%' THEN 'team'
               WHEN action LIKE 'PHONE\\_%' OR action LIKE 'CUSTOMER\\_%' THEN 'customers'
               ELSE 'settings'
             END AS grp,
             CASE raw.entity
               WHEN 'order' THEN o.order_no
               WHEN 'product' THEN p.name
               WHEN 'user' THEN t.full_name
               WHEN 'ad_campaign' THEN c.name
             END AS label,
             u.full_name AS actor_name, u.role AS actor_role
      FROM raw
      LEFT JOIN users u ON u.id = raw.actor_id
      LEFT JOIN orders o ON raw.entity = 'order' AND o.id = raw.entity_id
      LEFT JOIN products p ON raw.entity = 'product' AND p.id = raw.entity_id
      LEFT JOIN users t ON raw.entity = 'user' AND t.id = raw.entity_id
      LEFT JOIN ad_campaigns c ON raw.entity = 'ad_campaign' AND c.id = raw.entity_id
  )`;

const FEED_WHERE = `
  WHERE (:grp IS NULL OR f.grp = :grp)
    AND (:actor IS NULL
         OR (:actor = 0 AND f.actor_id IS NULL)
         OR f.actor_id = :actor)
    AND (CAST(:from AS DATE) IS NULL OR f.at >= CONVERT_TZ(CAST(:from AS DATETIME), '+03:00', '+00:00'))
    AND (CAST(:to AS DATE) IS NULL OR f.at < CONVERT_TZ(CAST(:to AS DATETIME) + INTERVAL 1 DAY, '+03:00', '+00:00'))
    AND (:q IS NULL OR f.label LIKE :q OR f.details LIKE :q)`;

function details(text: string | null): unknown {
  if (text == null) return null;
  try {
    const node = JSON.parse(text);
    // JSON_OBJECT keeps empty fields as null; drop them so the page only shows what was filled in
    if (node && typeof node === "object" && !Array.isArray(node)) {
      for (const k of Object.keys(node)) if (node[k] === null) delete node[k];
    }
    return node;
  } catch {
    return null;
  }
}

/** actor = a user id, or 0 for things nobody on the team did (website orders, the system). */
api.get("/api/admin/activity", async (c) => {
  const group = c.q("group");
  const actor = c.qInt("actor");
  const from = c.qDate("from"), to = c.qDate("to");
  const page = c.qInt("page", 0)!, size = c.qInt("size", 50)!;
  const g = group == null || group.trim() === "" ? null : group.trim();
  if (g != null && !GROUPS.includes(g)) throw bad("نوع غير معروف");
  const s = Math.min(Math.max(size, 1), 100);
  const p = Math.max(page, 0);
  const params = { grp: g, actor, from, to, q: likeContains(c.q("q")), limit: s, offset: p * s };
  const total = Number(await value(`${FEED} SELECT COUNT(*) FROM feed f ${FEED_WHERE}`, params));
  const rows = await query<any>(
    `${FEED} SELECT * FROM feed f ${FEED_WHERE} ORDER BY f.at DESC, f.\`key\` DESC LIMIT :limit OFFSET :offset`, params,
  );
  return {
    items: rows.map((r) => ({
      key: r.key, at: r.at, actorId: r.actor_id ?? null, actorName: r.actor_name ?? null, actorRole: r.actor_role ?? null,
      action: r.action, group: r.grp, entity: r.entity, entityId: r.entity_id ?? null, label: r.label ?? null,
      details: details(r.details),
    })),
    total, page: p, size: s,
  };
});

/** Everyone who can appear as "who": admins and employees, deleted ones too (their old actions stay). */
api.get("/api/admin/activity/actors", async () =>
  (await query<any>(
    `SELECT id, full_name, role, deleted_at IS NOT NULL AS deleted FROM users
     WHERE role IN ('ADMIN', 'EMPLOYEE') ORDER BY deleted_at IS NOT NULL, role, full_name`,
  )).map((r) => ({ id: r.id, name: r.full_name, role: r.role, deleted: bool(r.deleted) })));
