import { api } from "../router";
import { insert, one, query, update, value } from "../db";
import { bad, conflict, notFound } from "../http";
import { parse, S } from "../validate";
import { audit, blankToNull, daysBetween, round2, todayAmman, bool } from "../util";

/**
 * The cash box (الصندوق) and the accounting screens. Rules agreed with the owner (2026-12-05):
 * - Stock added as RESTOCK (including a variant's first stock) takes wholesale price x qty out of the box.
 * - A delivered order puts its grand total minus the courier cost into the box, on the day it was delivered.
 *   A returned or refused order puts only its delivery fee minus the courier cost.
 * - Ad campaigns come out day by day up to today: the daily budget, or the whole cost spread over its days.
 * - Salaries come out when the admin presses "pay" for an employee and a month.
 * - Opening balance, deposits, withdrawals and expenses are entered by hand.
 */

// ---------------------------------------------------------------- shared SQL (dashboard, cash box, campaigns)

/** When order `o` reached its current status (used for DELIVERED / RETURNED / REFUSED). */
export const SETTLED_AT = `COALESCE((SELECT MAX(h.changed_at) FROM order_status_history h
                  WHERE h.order_id = o.id AND h.to_status = o.status), o.updated_at)`;

/** Cash a settled order `o` brought in: the full total when delivered, only the fee when returned or refused. */
export const ORDER_CASH =
  "(CASE WHEN o.status = 'DELIVERED' THEN o.grand_total ELSE o.delivery_fee END - COALESCE(o.delivery_cost, 0))";

/** Midnight in Amman at the start of an Amman day given as a named DATE parameter. */
export const dayStart = (param: string) => `CONVERT_TZ(CAST(:${param} AS DATETIME), '+03:00', '+00:00')`;
/** Midnight in Amman at the end of an Amman day given as a named DATE parameter. */
export const dayEnd = (param: string) => `CONVERT_TZ(CAST(:${param} AS DATETIME) + INTERVAL 1 DAY, '+03:00', '+00:00')`;

/**
 * One row per campaign with its last day and its cost per day. DAILY: the daily budget for every day it runs.
 * TOTAL: the cost spread evenly over its days. A campaign with no end date runs until :today.
 */
export const CAMPAIGN_DAYS = `campaign_days AS (
            SELECT c.id, c.name, c.platform, c.start_date,
                   GREATEST(COALESCE(c.end_date, CAST(:today AS DATE)), c.start_date) AS last_day,
                   CASE WHEN c.budget_type = 'DAILY' THEN COALESCE(c.daily_budget, 0)
                        ELSE c.cost / (DATEDIFF(GREATEST(COALESCE(c.end_date, CAST(:today AS DATE)), c.start_date),
                                                c.start_date) + 1)
                   END AS rate
            FROM ad_campaigns c
        )`;

/** Days of campaign_days row `d` inside [a, b] (SQL date expressions), never negative. */
export const overlapDays = (a: string, b: string) =>
  `GREATEST(0, DATEDIFF(LEAST(d.last_day, ${b}), GREATEST(d.start_date, ${a})) + 1)`;

// ---------------------------------------------------------------- helpers

const BEGINNING = "2000-01-01";
const MAX_DAYS = 366 * 3;

const ENTRY_SELECT = `
  SELECT e.*, u.full_name AS employee_name, v.product_id, p.name AS product_name, v.color, v.size,
         cb.full_name AS created_by_name
  FROM cash_entries e
  LEFT JOIN users u ON u.id = e.employee_id
  LEFT JOIN product_variants v ON v.id = e.variant_id
  LEFT JOIN products p ON p.id = v.product_id
  LEFT JOIN users cb ON cb.id = e.created_by`;

const KIND_TITLES: Record<string, string> = {
  OPENING: "رصيد افتتاحي", DEPOSIT: "إيداع", WITHDRAWAL: "سحب",
  EXPENSE: "مصروف", SALARY: "راتب", PURCHASE: "شراء بضاعة",
};
const SETTLED_TITLES: Record<string, string> = {
  DELIVERED: "تم التسليم", RETURNED: "مرتجع", REFUSED: "مرفوض عند المعاينة",
};
const KINDS = ["OPENING", "DEPOSIT", "WITHDRAWAL", "EXPENSE", "SALARY", "PURCHASE"];

export const money = (v: unknown): number => round2(v == null ? 0 : Number(v));

export function range(from: string | null, to: string | null, today: string): [string, string] {
  if (to == null) to = today;
  if (from == null) from = to.slice(0, 8) + "01";
  if (from > to) throw bad("تاريخ البداية بعد تاريخ النهاية");
  if (daysBetween(from, to) > MAX_DAYS) throw bad("المدة طويلة جداً، اختر ثلاث سنوات أو أقل");
  return [from, to];
}

function checkDate(d: string) {
  if (d > todayAmman()) throw bad("التاريخ لا يمكن أن يكون في المستقبل");
  if (d < BEGINNING) throw bad("التاريخ غير صحيح");
}

function month(text: string | null): string {
  const m = (text ?? "").match(/^(\d{4})-(\d{2})$/);
  if (!m || +m[2] < 1 || +m[2] > 12) throw bad("الشهر غير صحيح");
  return `${m[1]}-${m[2]}-01`;
}

/** Expenses need a category; other kinds never keep one. */
function category(kind: string, c: string | null): string | null {
  if (kind !== "EXPENSE") return null;
  const v = blankToNull(c);
  if (v == null) throw bad("اختر نوع المصروف");
  return v;
}

const entryRow = (r: any) => ({
  id: r.id, kind: r.kind, amount: money(r.amount), date: r.entry_date, category: r.category, note: r.note,
  employeeId: r.employee_id, employeeName: r.employee_name, salaryMonth: r.salary_month,
  variantId: r.variant_id, productId: r.product_id ?? null, productName: r.product_name ?? null,
  color: r.color ?? null, size: r.size ?? null, qty: r.qty, unitCost: r.unit_cost,
  createdByName: r.created_by_name ?? null, createdAt: r.created_at,
});
type Entry = ReturnType<typeof entryRow>;

// ---------------------------------------------------------------- balance and flows

/** Money in and out over [from, to] (Amman days, both included). Ads only count days up to today. */
export async function flow(from: string, to: string, today: string) {
  const p = { from, to, today };
  const byKind: Record<string, number> = {};
  for (const r of await query<any>(
    `SELECT kind, SUM(amount) AS amount FROM cash_entries
     WHERE deleted_at IS NULL AND entry_date BETWEEN :from AND :to GROUP BY kind`, p,
  )) byKind[r.kind] = Number(r.amount);
  const o = (await one<any>(
    `SELECT COALESCE(SUM(${ORDER_CASH}), 0) AS cash, COUNT(*) AS n,
            COUNT(CASE WHEN o.delivery_cost IS NULL THEN 1 END) AS missing
     FROM orders o WHERE o.deleted_at IS NULL AND o.status IN ('DELIVERED', 'RETURNED', 'REFUSED')
       AND ${SETTLED_AT} >= ${dayStart("from")} AND ${SETTLED_AT} < ${dayEnd("to")}`, p,
  ))!;
  const ads = await adSpend(p);
  const opening = money(byKind.OPENING), deposits = money(byKind.DEPOSIT);
  const withdrawals = money(byKind.WITHDRAWAL), purchases = money(byKind.PURCHASE);
  const salaries = money(byKind.SALARY), expenses = money(byKind.EXPENSE);
  const ordersIn = money(o.cash);
  const totalIn = round2(opening + deposits + ordersIn);
  const totalOut = round2(withdrawals + purchases + ads + salaries + expenses);
  return {
    opening, deposits, ordersIn, withdrawals, purchases, ads, salaries, expenses,
    totalIn, totalOut, net: round2(totalIn - totalOut), settledOrders: Number(o.n), missingDeliveryCost: Number(o.missing),
  };
}

/** Campaign spend over [:from, :to], never past :today. */
export async function adSpend(p: { from: string; to: string; today: string }): Promise<number> {
  const v = await value(
    `WITH ${CAMPAIGN_DAYS} SELECT ROUND(COALESCE(SUM(d.rate * ${overlapDays("CAST(:from AS DATE)", "LEAST(CAST(:to AS DATE), CAST(:today AS DATE))")}), 0), 2)
     FROM campaign_days d`, p,
  );
  return money(v);
}

/** Everything that went in and out of the box up to today. */
export async function balance(): Promise<number> {
  const today = todayAmman();
  return (await flow(BEGINNING, today, today)).net;
}

/** Salaries and other expenses paid inside [from, to]; the dashboard takes them off the profit. */
export async function salariesAndExpenses(from: string, to: string): Promise<[number, number]> {
  const r = (await one<any>(
    `SELECT COALESCE(SUM(CASE WHEN kind = 'SALARY' THEN amount END), 0)  AS salaries,
            COALESCE(SUM(CASE WHEN kind = 'EXPENSE' THEN amount END), 0) AS expenses
     FROM cash_entries WHERE deleted_at IS NULL AND entry_date BETWEEN :from AND :to`, { from, to },
  ))!;
  return [money(r.salaries), money(r.expenses)];
}

async function summary(fromQ: string | null, toQ: string | null) {
  const today = todayAmman();
  const [from, to] = range(fromQ, toQ, today);
  const byCategory = (await query<any>(
    `SELECT category, SUM(amount) AS amount, COUNT(*) AS n FROM cash_entries
     WHERE deleted_at IS NULL AND kind = 'EXPENSE' AND entry_date BETWEEN :from AND :to
     GROUP BY category ORDER BY SUM(amount) DESC`, { from, to },
  )).map((r) => ({ category: r.category, amount: money(r.amount), count: Number(r.n) }));
  return { from, to, balance: await balance(), period: await flow(from, to, today), expensesByCategory: byCategory };
}

// ---------------------------------------------------------------- statement

function title(e: Entry): string {
  switch (e.kind) {
    case "EXPENSE": return "مصروف: " + e.category;
    case "SALARY": return "راتب " + e.employeeName;
    case "PURCHASE": return "شراء بضاعة: " + e.productName;
    default: return KIND_TITLES[e.kind];
  }
}

function detail(e: Entry): string | null {
  let d: string | null = null;
  if (e.kind === "SALARY") d = "عن شهر " + String(e.salaryMonth).slice(0, 7);
  else if (e.kind === "PURCHASE") d = `${e.color} · ${e.size} · ${e.qty} × ${Number(e.unitCost).toFixed(2)}`;
  if (e.note == null) return d;
  return d == null ? e.note : d + " · " + e.note;
}

export async function movements(fromQ: string | null, toQ: string | null) {
  const today = todayAmman();
  const [from, to] = range(fromQ, toQ, today);
  const p = { from, to, today };
  const out: any[] = [];
  for (const e of await entries(null, null, from, to)) {
    const isIn = e.kind === "OPENING" || e.kind === "DEPOSIT";
    out.push({
      type: e.kind, date: e.date, amount: isIn ? e.amount : -e.amount, title: title(e), detail: detail(e),
      entryId: e.id, orderId: null, campaignId: null, productId: e.productId, employeeId: e.employeeId,
    });
  }
  for (const r of await query<any>(
    `SELECT o.id, o.order_no, o.status, o.customer_name, o.delivery_cost, ${ORDER_CASH} AS cash,
            DATE(CONVERT_TZ(${SETTLED_AT}, '+00:00', '+03:00')) AS day
     FROM orders o WHERE o.deleted_at IS NULL AND o.status IN ('DELIVERED', 'RETURNED', 'REFUSED')
       AND ${SETTLED_AT} >= ${dayStart("from")} AND ${SETTLED_AT} < ${dayEnd("to")}`, p,
  )) {
    out.push({
      type: "ORDER", date: r.day, amount: money(r.cash), title: "طلب " + r.order_no,
      detail: SETTLED_TITLES[r.status] + " · " + r.customer_name + (r.delivery_cost == null ? " · بلا تكلفة مندوب" : ""),
      entryId: null, orderId: r.id, campaignId: null, productId: null, employeeId: null,
    });
  }
  const days = overlapDays("CAST(:from AS DATE)", "LEAST(CAST(:to AS DATE), CAST(:today AS DATE))");
  for (const r of await query<any>(
    `WITH ${CAMPAIGN_DAYS} SELECT d.id, d.name, d.platform, ROUND(d.rate * ${days}, 2) AS spend,
            ${days} AS days, LEAST(d.last_day, CAST(:to AS DATE), CAST(:today AS DATE)) AS day
     FROM campaign_days d WHERE ${days} > 0`, p,
  )) {
    const n = Number(r.days);
    out.push({
      type: "AD", date: String(r.day).slice(0, 10), amount: -money(r.spend), title: "إعلان: " + r.name,
      detail: (r.platform === "FACEBOOK" ? "فيسبوك" : "إنستغرام") + " · " + n + (n === 1 ? " يوم" : " أيام") + " في هذه المدة",
      entryId: null, orderId: null, campaignId: r.id, productId: null, employeeId: null,
    });
  }
  const kept = out.filter((m) => m.amount !== 0);
  kept.forEach((m) => { if (Object.is(m.amount, -0)) m.amount = 0; });
  return kept.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

// ---------------------------------------------------------------- stored entries

async function entries(kind: string | null, employeeId: number | null, from: string | null, to: string | null) {
  const rows = await query<any>(
    `${ENTRY_SELECT}
     WHERE e.deleted_at IS NULL
       AND (:kind IS NULL OR e.kind = :kind)
       AND (:emp IS NULL OR e.employee_id = :emp)
       AND (CAST(:from AS DATE) IS NULL OR e.entry_date >= CAST(:from AS DATE))
       AND (CAST(:to AS DATE) IS NULL OR e.entry_date <= CAST(:to AS DATE))
     ORDER BY e.entry_date DESC, e.id DESC
     LIMIT 1000`,
    { kind, emp: employeeId, from, to },
  );
  return rows.map(entryRow);
}

async function entry(id: number) {
  const r = await one<any>(`${ENTRY_SELECT} WHERE e.id = :id AND e.deleted_at IS NULL`, { id });
  if (!r) throw notFound("الحركة غير موجودة");
  return entryRow(r);
}

const isDuplicate = (e: any) => e && e.errno === 1062;

async function createEntry(r: any, adminId: number) {
  checkDate(r.date);
  const cat = category(r.kind, r.category);
  let id: number;
  try {
    id = await insert(
      `INSERT INTO cash_entries (kind, amount, entry_date, category, note, created_by)
       VALUES (:kind, :amount, :date, :category, :note, :by)`,
      { kind: r.kind, amount: r.amount, date: r.date, category: cat, note: blankToNull(r.note), by: adminId },
    );
  } catch (e) {
    if (isDuplicate(e)) throw conflict("الرصيد الافتتاحي مسجّل من قبل، عدّله بدل إضافة رصيد جديد");
    throw e;
  }
  await audit(adminId, "CASH_ENTRY_CREATED", "cash_entry", id, { kind: r.kind, amount: r.amount });
  return entry(id);
}

async function updateEntry(id: number, r: any, adminId: number) {
  const old = await entry(id);
  if (old.kind === "PURCHASE") throw bad("حركة شراء البضاعة تُسجَّل تلقائياً من المخزون، يمكن حذفها فقط");
  checkDate(r.date);
  await update(
    "UPDATE cash_entries SET amount = :amount, entry_date = :date, category = :category, note = :note WHERE id = :id",
    { amount: r.amount, date: r.date, category: category(old.kind, r.category), note: blankToNull(r.note), id },
  );
  await audit(adminId, "CASH_ENTRY_UPDATED", "cash_entry", id, { kind: old.kind, from: old.amount, to: r.amount });
  return entry(id);
}

/** Soft delete. Deleting a purchase gives the money back to the box but leaves the stock as it is. */
async function deleteEntry(id: number, adminId: number) {
  const e = await entry(id);
  await update("UPDATE cash_entries SET deleted_at = NOW(6) WHERE id = :id", { id });
  await audit(adminId, "CASH_ENTRY_DELETED", "cash_entry", id, { kind: e.kind, amount: e.amount });
}

/**
 * Called inside the stock transaction when stock is added as RESTOCK.
 * Takes the product's current wholesale price; a product with a zero price costs nothing.
 */
export async function recordPurchase(variantId: number, movementId: number, qty: number, adminId: number | null) {
  if (qty <= 0) return;
  const unit = await one<any>(
    "SELECT p.wholesale_price AS w FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = :v",
    { v: variantId },
  );
  if (!unit || unit.w == null || Number(unit.w) === 0) return;
  const amount = round2(Number(unit.w) * qty);
  await update(
    `INSERT INTO cash_entries (kind, amount, entry_date, variant_id, stock_movement_id, qty, unit_cost, created_by)
     VALUES ('PURCHASE', :amount, :date, :v, :m, :qty, :unit, :by)`,
    { amount, date: todayAmman(), v: variantId, m: movementId, qty, unit: unit.w, by: adminId },
  );
}

// ---------------------------------------------------------------- salaries

async function payroll(monthText: string) {
  const m = month(monthText);
  const paid = new Map<number, Entry>();
  for (const r of await query<any>(
    `${ENTRY_SELECT} WHERE e.deleted_at IS NULL AND e.kind = 'SALARY' AND e.salary_month = :m`, { m },
  )) {
    const e = entryRow(r);
    paid.set(e.employeeId, e);
  }
  const rows = (await query<any>(
    `SELECT u.id, u.full_name, u.status, (u.deleted_at IS NOT NULL) AS deleted, p.salary
     FROM users u LEFT JOIN employee_profiles p ON p.user_id = u.id
     WHERE u.role = 'EMPLOYEE'
       AND (u.deleted_at IS NULL OR u.id IN (:paid))
     ORDER BY (u.deleted_at IS NOT NULL), (u.status = 'ACTIVE') DESC, u.full_name`,
    { paid: paid.size ? [...paid.keys()] : [-1] },
  )).map((r) => ({
    employeeId: r.id, fullName: r.full_name, status: r.status, deleted: bool(r.deleted),
    salary: r.salary, paid: paid.get(r.id) ?? null,
  }));
  let due = 0, total = 0;
  for (const r of rows) {
    if (r.paid) total += r.paid.amount;
    else if (!r.deleted && r.salary != null) due += Number(r.salary);
  }
  return { month: m.slice(0, 7), rows, totalDue: money(due), totalPaid: money(total) };
}

async function paySalary(r: any, adminId: number) {
  const m = month(r.month);
  const today = todayAmman();
  const nextMonth = (() => {
    const [y, mo] = today.split("-").map(Number);
    return mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, "0")}-01`;
  })();
  if (m > nextMonth) throw bad("لا يمكن صرف راتب لأكثر من شهر قادم");
  const date = r.date ?? today;
  checkDate(date);
  const u = await one<any>(
    "SELECT full_name FROM users WHERE id = :id AND role = 'EMPLOYEE' AND deleted_at IS NULL", { id: r.employeeId },
  );
  if (!u) throw notFound("الموظف غير موجود");
  let id: number;
  try {
    id = await insert(
      `INSERT INTO cash_entries (kind, amount, entry_date, note, employee_id, salary_month, created_by)
       VALUES ('SALARY', :amount, :date, :note, :emp, :m, :by)`,
      { amount: r.amount, date, note: blankToNull(r.note), emp: r.employeeId, m, by: adminId },
    );
  } catch (e) {
    if (isDuplicate(e)) throw conflict("راتب " + u.full_name + " عن هذا الشهر مصروف من قبل");
    throw e;
  }
  await audit(adminId, "SALARY_PAID", "cash_entry", id, { employeeId: r.employeeId, month: r.month, amount: r.amount });
  return entry(id);
}

// ---------------------------------------------------------------- routes

const amount = () => S.dec({ notNull: true, decMin: 0.01, digits: [8, 2] });

api.get("/api/admin/finance/summary", async (c) => summary(c.qDate("from"), c.qDate("to")));
api.get("/api/admin/finance/movements", async (c) => movements(c.qDate("from"), c.qDate("to")));
api.get("/api/admin/finance/entries", async (c) => {
  const kind = c.q("kind");
  const employeeId = c.qInt("employeeId");
  const from = c.qDate("from"), to = c.qDate("to");
  if (kind != null && !KINDS.includes(kind)) throw bad("نوع الحركة غير معروف");
  return entries(kind, employeeId, from, to);
});
api.post("/api/admin/finance/entries", async (c) =>
  createEntry(parse(await c.body(), {
    kind: S.str({ notNull: true, pattern: /^(OPENING|DEPOSIT|WITHDRAWAL|EXPENSE)$/ }),
    amount: amount(),
    date: S.date({ notNull: true }),
    category: S.str({ size: [0, 40] }),
    note: S.str({ size: [0, 500] }),
  }), c.me.id));
api.put("/api/admin/finance/entries/{id}", async (c) => {
  const id = c.id();
  return updateEntry(id, parse(await c.body(), {
    amount: amount(),
    date: S.date({ notNull: true }),
    category: S.str({ size: [0, 40] }),
    note: S.str({ size: [0, 500] }),
  }), c.me.id);
});
api.post("/api/admin/finance/entries/{id}/delete", async (c) => {
  await deleteEntry(c.id(), c.me.id);
  return { deleted: true };
});
/** month = YYYY-MM; missing = this month. */
api.get("/api/admin/finance/salaries", async (c) => payroll(c.q("month") ?? todayAmman().slice(0, 7)));
api.post("/api/admin/finance/salaries", async (c) =>
  paySalary(parse(await c.body(), {
    employeeId: S.int({ notNull: true }),
    month: S.str({ notBlank: true, pattern: /^\d{4}-\d{2}$/ }),
    amount: amount(),
    date: S.date(),
    note: S.str({ size: [0, 500] }),
  }), c.me.id));


