import { api } from "../router";
import { query } from "../db";
import { bad } from "../http";
import { addDays, bool, round2, todayAmman, AMMAN_OFFSET_MS } from "../util";
import { movements as movementsFor } from "./finance";

// =====================================================================
// CSV that Excel opens correctly: UTF-8 with a BOM (so Arabic shows), every cell quoted. Cells that would start
// a formula (= + - @) get a leading apostrophe, so a customer's name or note can never run as a formula.
// =====================================================================

class Raw { constructor(readonly value: string) {} }
/** A money amount, written with two decimals like Java's BigDecimal. */
class Money { constructor(readonly value: number) {} }

class Csv {
  private sb = "﻿";
  row(...cells: unknown[]): this {
    this.sb += cells.map(cell).join(",") + "\r\n";
    return this;
  }
  text(): string {
    return this.sb;
  }
}

/** Keeps the leading 0 of a phone number: Excel would read 0790000000 as a number and drop it. */
const phone = (p: string) => new Raw('="' + p.replace(/[^0-9~]/g, "") + '"');
const m = (v: unknown) => (v == null ? null : new Money(Number(v)));

function cell(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Raw) return v.value;
  if (v instanceof Money) return v.value.toFixed(2);
  if (typeof v === "number") return String(v);
  let s = String(v).replace(/\r\n/g, "\n");
  if (s.length && "=+-@\t".includes(s[0])) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

/** "2026-12-06T10:00:00Z" (UTC) -> "2026-12-06 13:00" in Amman. */
function stamp(instant: string): string {
  return new Date(Date.parse(instant) + AMMAN_OFFSET_MS).toISOString().slice(0, 16).replace("T", " ");
}

function plusYear(d: string): string {
  const [y, mo, day] = d.split("-").map(Number);
  const last = new Date(Date.UTC(y + 1, mo, 0)).getUTCDate();
  return `${y + 1}-${String(mo).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

function yearRange(from: string | null, to: string | null, defaultFrom: (t: string) => string): [string, string] {
  const t = to ?? todayAmman();
  const f = from ?? defaultFrom(t);
  if (f > t) throw bad("تاريخ البداية بعد تاريخ النهاية");
  if (plusYear(f) < t) throw bad("الفترة سنة على الأكثر");
  return [f, t];
}

// =====================================================================
// per product (and per colour/size): ordered, delivered, sent back, earned, and still on the shelf
// =====================================================================

/** Missing to = today; missing from = 30 days before to. At most one year. */
api.get("/api/admin/reports/products", async (c) => {
  const [f, t] = yearRange(c.qDate("from"), c.qDate("to"), (t) => addDays(t, -29));
  const rows = await query<any>(
    `WITH it AS (
         SELECT i.variant_id, i.qty, i.unit_sale_price, i.unit_wholesale_price, o.status
         FROM order_items i JOIN orders o ON o.id = i.order_id
         WHERE o.deleted_at IS NULL
           AND o.created_at >= CONVERT_TZ(CAST(:from AS DATETIME), '+03:00', '+00:00')
           AND o.created_at < CONVERT_TZ(CAST(:to AS DATETIME) + INTERVAL 1 DAY, '+03:00', '+00:00')
     ), v AS (
         SELECT v.id, v.product_id, v.color, v.size, v.stock_qty,
                COALESCE(SUM(CASE WHEN it.status <> 'CANCELLED' THEN it.qty END), 0) AS ordered,
                COALESCE(SUM(CASE WHEN it.status = 'DELIVERED' THEN it.qty END), 0) AS delivered,
                COALESCE(SUM(CASE WHEN it.status IN ('RETURNED', 'REFUSED') THEN it.qty END), 0) AS returned,
                COALESCE(SUM(CASE WHEN it.status = 'DELIVERED' THEN it.qty * it.unit_sale_price END), 0) AS revenue,
                COALESCE(SUM(CASE WHEN it.status = 'DELIVERED' THEN it.qty * (it.unit_sale_price - it.unit_wholesale_price) END), 0) AS profit
         FROM product_variants v LEFT JOIN it ON it.variant_id = v.id
         GROUP BY v.id
     ), last AS (
         SELECT v.product_id, MAX(o.created_at) AS last_at
         FROM order_items i JOIN orders o ON o.id = i.order_id JOIN product_variants v ON v.id = i.variant_id
         WHERE o.deleted_at IS NULL AND o.status <> 'CANCELLED'
         GROUP BY v.product_id
     )
     SELECT p.id AS product_id, p.name, c.name AS category, p.deleted_at IS NOT NULL AS deleted, last.last_at,
            v.id, v.color, v.size, v.stock_qty, v.ordered, v.delivered, v.returned, v.revenue, v.profit
     FROM products p
     JOIN categories c ON c.id = p.category_id
     JOIN v ON v.product_id = p.id
     LEFT JOIN last ON last.product_id = p.id
     WHERE p.deleted_at IS NULL
        OR EXISTS (SELECT 1 FROM v x WHERE x.product_id = p.id AND (x.ordered > 0 OR x.returned > 0))
     ORDER BY p.id, v.color, v.size`,
    { from: f, to: t },
  );
  const products = new Map<number, any>();
  for (const r of rows) {
    const stock = Number(r.stock_qty), ordered = Number(r.ordered), delivered = Number(r.delivered), returned = Number(r.returned);
    let p = products.get(r.product_id);
    if (!p) {
      p = {
        id: r.product_id, name: r.name, category: r.category, deleted: bool(r.deleted), stock: 0, ordered: 0,
        delivered: 0, returned: 0, revenue: 0, profit: 0, lastOrderedAt: r.last_at ?? null, variants: [] as any[],
      };
      products.set(r.product_id, p);
    }
    p.variants.push({ id: r.id, color: r.color, size: r.size, stock, ordered, delivered, returned });
    p.stock += stock;
    p.ordered += ordered;
    p.delivered += delivered;
    p.returned += returned;
    p.revenue = round2(p.revenue + Number(r.revenue));
    p.profit = round2(p.profit + Number(r.profit));
  }
  return { from: f, to: t, products: [...products.values()] };
});

// =====================================================================
// spreadsheets: orders, order lines and the cash-box statement (they carry wholesale costs: admin only)
// =====================================================================

const STATUSES = ["PENDING_PAYMENT", "PREPARING", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED", "REFUSED"];
const STATUS_AR: Record<string, string> = {
  PENDING_PAYMENT: "بانتظار الدفع", PREPARING: "قيد التجهيز", SHIPPED: "تم الشحن",
  DELIVERED: "تم التسليم", CANCELLED: "ملغى", RETURNED: "مرتجع", REFUSED: "رُفض عند الاستلام",
};
const PAYMENT_AR: Record<string, string> = { UNPAID: "غير مدفوع", AWAITING_TRANSFER: "بانتظار التحويل", PAID: "مدفوع" };
const SOURCE_AR: Record<string, string> = { WEBSITE: "الموقع", EMPLOYEE: "موظف", ADMIN: "المدير" };
const CASH_AR: Record<string, string> = {
  OPENING: "رصيد افتتاحي", DEPOSIT: "إيداع", WITHDRAWAL: "سحب", EXPENSE: "مصروف", SALARY: "راتب",
  PURCHASE: "شراء بضاعة", ORDER: "طلب", AD: "إعلان",
};

const EXPORT_WHERE = `
  WHERE o.deleted_at IS NULL
    AND o.created_at >= CONVERT_TZ(CAST(:from AS DATETIME), '+03:00', '+00:00')
    AND o.created_at < CONVERT_TZ(CAST(:to AS DATETIME) + INTERVAL 1 DAY, '+03:00', '+00:00')
    AND (:status IS NULL OR o.status = :status)`;

/** Missing to = today; missing from = first day of to's month. */
const monthRange = (from: string | null, to: string | null) => yearRange(from, to, (t) => t.slice(0, 8) + "01");

function exportParams(r: [string, string], status: string | null) {
  const s = status == null || status.trim() === "" ? null : status.trim();
  if (s != null && !STATUSES.includes(s)) throw bad("حالة غير معروفة");
  return { from: r[0], to: r[1], status: s };
}

function file(csv: Csv, name: string, r: [string, string]): Response {
  return new Response(csv.text(), {
    status: 200,
    headers: {
      "Content-Type": "text/csv;charset=UTF-8",
      "Content-Disposition": `attachment; filename="ayla-${name}-${r[0]}_${r[1]}.csv"`,
    },
  });
}

/** One row per order created in the range. */
api.get("/api/admin/export/orders", async (c) => {
  const r = monthRange(c.qDate("from"), c.qDate("to"));
  const p = exportParams(r, c.q("status"));
  const csv = new Csv().row("رقم الطلب", "التاريخ", "المصدر", "الحالة", "طريقة الدفع", "حالة الدفع", "الزبونة", "الهاتف",
    "المحافظة", "العنوان", "عدد القطع", "مجموع القطع", "رسوم التوصيل", "المجموع", "تكلفة المندوب",
    "تكلفة القطع (جملة)", "أنشأه", "الحملة", "ملاحظات", "ملاحظات التوصيل");
  for (const o of await query<any>(
    `SELECT o.*, u.full_name AS created_by_name, c.name AS campaign_name,
            (SELECT COALESCE(SUM(i.qty), 0) FROM order_items i WHERE i.order_id = o.id) AS pieces,
            (SELECT COALESCE(SUM(i.qty * i.unit_wholesale_price), 0) FROM order_items i WHERE i.order_id = o.id) AS items_cost
     FROM orders o
     LEFT JOIN users u ON u.id = o.created_by
     LEFT JOIN ad_campaigns c ON c.id = o.ad_campaign_id
     ${EXPORT_WHERE} ORDER BY o.created_at, o.id`, p,
  )) {
    csv.row(o.order_no, stamp(o.created_at), SOURCE_AR[o.source], STATUS_AR[o.status],
      o.payment_method === "CLIQ" ? "كليك" : "عند الاستلام", PAYMENT_AR[o.payment_status], o.customer_name,
      phone(o.phone), o.governorate, o.address, Number(o.pieces), m(o.items_total), m(o.delivery_fee),
      m(o.grand_total), m(o.delivery_cost), m(o.items_cost), o.created_by_name, o.campaign_name, o.notes,
      o.delivery_notes);
  }
  return file(csv, "orders", r);
});

/** One row per piece line, for "what sold" pivots. */
api.get("/api/admin/export/order-items", async (c) => {
  const r = monthRange(c.qDate("from"), c.qDate("to"));
  const p = exportParams(r, c.q("status"));
  const csv = new Csv().row("رقم الطلب", "التاريخ", "الحالة", "الموديل", "اللون", "المقاس", "الكمية",
    "سعر البيع", "سعر الجملة", "مجموع البيع", "الهامش");
  for (const i of await query<any>(
    `SELECT o.order_no, o.created_at, o.status, i.product_name, i.color, i.size, i.qty,
            i.unit_sale_price, i.unit_wholesale_price
     FROM order_items i JOIN orders o ON o.id = i.order_id
     ${EXPORT_WHERE} ORDER BY o.created_at, o.id, i.id`, p,
  )) {
    const sale = Number(i.unit_sale_price), cost = Number(i.unit_wholesale_price);
    csv.row(i.order_no, stamp(i.created_at), STATUS_AR[i.status], i.product_name, i.color, i.size, i.qty,
      m(sale), m(cost), m(round2(sale * i.qty)), m(round2((sale - cost) * i.qty)));
  }
  return file(csv, "order-items", r);
});

/** The cash-box statement, the same lines as the finance page. */
api.get("/api/admin/export/cash", async (c) => {
  const r = monthRange(c.qDate("from"), c.qDate("to"));
  const csv = new Csv().row("التاريخ", "النوع", "البيان", "التفاصيل", "المبلغ (+ داخل / - خارج)");
  for (const mv of await movementsFor(r[0], r[1])) {
    csv.row(mv.date, CASH_AR[mv.type] ?? mv.type, mv.title, mv.detail, m(mv.amount));
  }
  return file(csv, "cash", r);
});
