import { api } from "../router";
import type { AuthUser } from "../auth";
import { insert, one, query, update, value } from "../db";
import { HttpError, bad, conflict, notFound } from "../http";
import { parse, S, type Schema } from "../validate";
import { audit, blankToNull, bool, likeContains, normalizePhone, round2, todayAmman } from "../util";

/**
 * Orders: creation deducts stock, edits move the difference, cancel/return/refuse/delete put pieces back.
 * Every stock change is one stock_movements row, every status change one order_status_history row,
 * all inside the same transaction as the order change itself.
 */

export const ORDER_STATUSES = [
  "PENDING_PAYMENT", "PREPARING", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED", "REFUSED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
const PAYMENT_METHODS = ["COD", "CLIQ"] as const;
const PAYMENT_STATUSES = ["UNPAID", "AWAITING_TRANSFER", "PAID"] as const;

/** The moves the store agreed on. Anything else is refused. */
export function nextStatuses(s: OrderStatus): OrderStatus[] {
  switch (s) {
    case "PENDING_PAYMENT": return ["PREPARING", "CANCELLED"];
    case "PREPARING": return ["SHIPPED", "CANCELLED"];
    case "SHIPPED": return ["DELIVERED", "RETURNED", "REFUSED"];
    case "DELIVERED": return ["RETURNED"];
    default: return [];
  }
}
/** Items, customer details and payment method can change only before the parcel leaves. */
export const editable = (s: string) => s === "PENDING_PAYMENT" || s === "PREPARING";
/** In these states the pieces are back on the shelf (stock was restored on the way in). */
export const stockReturned = (s: string) => s === "CANCELLED" || s === "RETURNED" || s === "REFUSED";

export function label(s: string): string {
  switch (s) {
    case "PENDING_PAYMENT": return "بانتظار الدفع";
    case "PREPARING": return "قيد التجهيز";
    case "SHIPPED": return "تم الشحن";
    case "DELIVERED": return "تم التسليم";
    case "CANCELLED": return "ملغي";
    case "RETURNED": return "مرتجع";
    default: return "مرفوض عند المعاينة";
  }
}

/**
 * A website order nobody on the team has touched yet: still waiting (payment or preparing), with no status
 * change, edit or payment change by a team member. The "new" badge on the orders link counts these.
 */
export const UNTOUCHED_WEBSITE = `
  o.source = 'WEBSITE' AND o.status IN ('PENDING_PAYMENT', 'PREPARING') AND o.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM order_status_history h JOIN users t ON t.id = h.changed_by
                  WHERE h.order_id = o.id AND t.role IN ('ADMIN', 'EMPLOYEE'))
  AND NOT EXISTS (SELECT 1 FROM audit_logs a JOIN users t ON t.id = a.actor_id
                  WHERE a.entity = 'order' AND a.entity_id = o.id AND t.role IN ('ADMIN', 'EMPLOYEE'))
`;

// ---------------------------------------------------------------- request shapes

const ITEM: Schema = {
  variantId: S.int({ notNull: true }),
  qty: S.int({ notNull: true, min: 1, max: 99 }),
};

export const ORDER_REQUEST: Schema = {
  customerName: S.str({ notBlank: true, size: [0, 120] }),
  phone: S.str({ notBlank: true, size: [0, 20] }),
  governorate: S.str({ notBlank: true, size: [0, 40] }),
  address: S.str({ notBlank: true, size: [0, 500] }),
  deliveryDate: S.date(),
  deliveryFee: S.dec({ decMin: 0, decMax: 999.99, digits: [3, 2] }),
  paymentMethod: S.enumOf(PAYMENT_METHODS, { notNull: true }),
  adCampaignId: S.int(),
  notes: S.str({ size: [0, 1000] }),
  items: S.list(ITEM, { notEmpty: true, size: [0, 30] }),
};

const STATUS_REQUEST: Schema = {
  status: S.enumOf(ORDER_STATUSES, { notNull: true }),
  note: S.str({ size: [0, 500] }),
};
const PAYMENT_REQUEST: Schema = {
  paymentStatus: S.enumOf(PAYMENT_STATUSES, { notNull: true }),
  proofUrl: S.str({ size: [0, 2000] }),
};
const DELIVERY_REQUEST: Schema = {
  deliveryNotes: S.str({ size: [0, 1000] }),
  deliveryCost: S.dec({ decMin: 0, decMax: 999.99, digits: [3, 2] }),
};
const DELETE_REQUEST: Schema = { reason: S.str({ size: [0, 500] }) };
const DECISION_REQUEST: Schema = { approve: S.bool({ notNull: true }), note: S.str({ size: [0, 500] }) };

// ---------------------------------------------------------------- reads

export function checkPhone(raw: string): string {
  const p = normalizePhone(raw);
  if (!/^07\d{8}$/.test(p)) throw bad("رقم الهاتف يجب أن يكون بصيغة 07XXXXXXXX");
  return p;
}

async function phoneCheck(raw: string) {
  const phone = checkPhone(raw);
  const r = (await one<any>(
    `SELECT COUNT(o.id) AS orders,
            COUNT(CASE WHEN o.status IN ('PENDING_PAYMENT', 'PREPARING', 'SHIPPED') THEN o.id END) AS open,
            COUNT(CASE WHEN o.status = 'DELIVERED' THEN o.id END) AS delivered,
            COUNT(CASE WHEN o.status IN ('RETURNED', 'REFUSED') THEN o.id END) AS returned,
            COUNT(CASE WHEN o.status = 'CANCELLED' THEN o.id END) AS cancelled,
            (SELECT b.reason FROM blocked_phones b WHERE b.phone = :p) AS block_reason,
            EXISTS (SELECT 1 FROM blocked_phones b WHERE b.phone = :p) AS blocked,
            EXISTS (SELECT 1 FROM users u WHERE u.phone = :p AND u.role = 'CUSTOMER' AND u.deleted_at IS NULL) AS has_account
     FROM orders o WHERE o.phone = :p AND o.deleted_at IS NULL`, { p: phone },
  ))!;
  const l = await one<any>(
    `SELECT customer_name, governorate, address, order_no, created_at FROM orders
     WHERE phone = :p AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`, { p: phone },
  );
  return {
    phone, orders: Number(r.orders), open: Number(r.open), delivered: Number(r.delivered),
    returned: Number(r.returned), cancelled: Number(r.cancelled), blocked: bool(r.blocked),
    blockReason: r.block_reason, hasAccount: bool(r.has_account),
    lastName: l?.customer_name ?? null, lastGovernorate: l?.governorate ?? null, lastAddress: l?.address ?? null,
    lastOrderNo: l?.order_no ?? null, lastAt: l?.created_at ?? null,
  };
}

async function newWebsiteOrders() {
  const r = (await one<any>(`SELECT COUNT(*) AS n, MAX(o.created_at) AS newest FROM orders o WHERE ${UNTOUCHED_WEBSITE}`))!;
  return { count: Number(r.n), newestAt: r.newest ?? null };
}

type ListArgs = {
  q: string | null; status: string | null; paymentStatus: string | null; source: string | null;
  createdBy: number | null; from: string | null; to: string | null; deletePending: boolean;
  newWebsite: boolean; page: number; size: number;
};

async function list(a: ListArgs) {
  const safeSize = Math.min(Math.max(a.size, 1), 100);
  const safePage = Math.max(a.page, 0);
  const where = `
    WHERE o.deleted_at IS NULL
      AND (:status IS NULL OR o.status = :status)
      AND (:payment IS NULL OR o.payment_status = :payment)
      AND (:source IS NULL OR o.source = :source)
      AND (:createdBy IS NULL OR o.created_by = :createdBy)
      AND (CAST(:from AS DATE) IS NULL OR o.created_at >= CONVERT_TZ(CAST(:from AS DATETIME), '+03:00', '+00:00'))
      AND (CAST(:to AS DATE) IS NULL OR o.created_at < CONVERT_TZ(CAST(:to AS DATETIME) + INTERVAL 1 DAY, '+03:00', '+00:00'))
      AND (:q IS NULL
           OR o.order_no LIKE :q OR o.customer_name LIKE :q
           OR o.phone LIKE :qPhone)
      AND (:deletePending = FALSE OR EXISTS (SELECT 1 FROM approval_requests a
           WHERE a.order_id = o.id AND a.type = 'DELETE_ORDER' AND a.status = 'PENDING'))
    ${a.newWebsite ? " AND " + UNTOUCHED_WEBSITE : ""}`;
  const qTrim = a.q == null ? "" : a.q.trim();
  const p = {
    status: blankToNull(a.status), payment: blankToNull(a.paymentStatus), source: blankToNull(a.source),
    createdBy: a.createdBy, from: a.from, to: a.to,
    q: likeContains(qTrim), qPhone: likeContains(normalizePhone(qTrim)),
    deletePending: a.deletePending, limit: safeSize, offset: safePage * safeSize,
  };
  const total = Number(await value(`SELECT COUNT(*) FROM orders o ${where}`, p));
  const rows = await query<any>(
    `SELECT o.id, o.order_no, o.source, o.status, o.payment_method, o.payment_status, o.customer_name,
            o.phone, o.governorate, o.grand_total, o.created_at, u.full_name AS created_by_name,
            (SELECT COALESCE(SUM(i.qty), 0) FROM order_items i WHERE i.order_id = o.id) AS item_count,
            EXISTS (SELECT 1 FROM approval_requests a WHERE a.order_id = o.id
                    AND a.type = 'DELETE_ORDER' AND a.status = 'PENDING') AS delete_pending
     FROM orders o
     LEFT JOIN users u ON u.id = o.created_by
     ${where} ORDER BY o.created_at DESC, o.id DESC LIMIT :limit OFFSET :offset`, p,
  );
  return {
    items: rows.map((r) => ({
      id: r.id, orderNo: r.order_no, source: r.source, status: r.status, paymentMethod: r.payment_method,
      paymentStatus: r.payment_status, customerName: r.customer_name, phone: r.phone, governorate: r.governorate,
      itemCount: Number(r.item_count), grandTotal: r.grand_total, createdByName: r.created_by_name,
      createdAt: r.created_at, deletePending: bool(r.delete_pending),
    })),
    total, page: safePage, size: safeSize,
  };
}

async function findOrder(id: number, forUpdate: boolean) {
  const o = await one<any>(`SELECT * FROM orders WHERE id = :id AND deleted_at IS NULL${forUpdate ? " FOR UPDATE" : ""}`, { id });
  if (!o) throw notFound("الطلب غير موجود");
  return o;
}

export async function getOrder(id: number) {
  const o = await findOrder(id, false);
  const items = (await query<any>(
    `SELECT i.*, v.product_id,
            (SELECT im.url FROM product_images im WHERE im.product_id = v.product_id
              ORDER BY (im.color = i.color) DESC, (im.kind = 'FRONT') DESC, im.sort_order, im.id
              LIMIT 1) AS image_url
     FROM order_items i JOIN product_variants v ON v.id = i.variant_id
     WHERE i.order_id = :id ORDER BY i.id`, { id },
  )).map((r) => ({
    id: r.id, variantId: r.variant_id, productId: r.product_id, productName: r.product_name,
    color: r.color, size: r.size, qty: r.qty, unitSalePrice: r.unit_sale_price,
    unitWholesalePrice: r.unit_wholesale_price, lineTotal: round2(r.unit_sale_price * r.qty), imageUrl: r.image_url,
  }));
  const history = (await query<any>(
    `SELECT h.from_status, h.to_status, h.note, h.changed_at, u.full_name
     FROM order_status_history h LEFT JOIN users u ON u.id = h.changed_by
     WHERE h.order_id = :id ORDER BY h.changed_at, h.id`, { id },
  )).map((r) => ({
    fromStatus: r.from_status, toStatus: r.to_status, changedByName: r.full_name, note: r.note, changedAt: r.changed_at,
  }));
  const pending = (await approvals("PENDING", id, null))[0] ?? null;
  const createdByName = o.created_by == null ? null
    : (await one<any>("SELECT full_name FROM users WHERE id = :u", { u: o.created_by }))?.full_name ?? null;
  const campaignName = o.ad_campaign_id == null ? null
    : (await one<any>("SELECT name FROM ad_campaigns WHERE id = :c", { c: o.ad_campaign_id }))?.name ?? null;
  const itemsCost = round2(items.reduce((s, i) => s + i.unitWholesalePrice * i.qty, 0));
  return {
    id: o.id, orderNo: o.order_no, source: o.source, status: o.status,
    nextStatuses: [...nextStatuses(o.status)].sort((a, b) => ORDER_STATUSES.indexOf(a) - ORDER_STATUSES.indexOf(b)),
    editable: editable(o.status), customerId: o.customer_id, customerName: o.customer_name, phone: o.phone,
    governorate: o.governorate, address: o.address, deliveryDate: o.delivery_date,
    paymentMethod: o.payment_method, paymentStatus: o.payment_status, paymentProofUrl: o.payment_proof_url,
    itemsTotal: o.items_total, deliveryFee: o.delivery_fee, grandTotal: o.grand_total, deliveryCost: o.delivery_cost,
    itemsCost, adCampaignId: o.ad_campaign_id, adCampaignName: campaignName, notes: o.notes,
    deliveryNotes: o.delivery_notes, createdById: o.created_by, createdByName, createdAt: o.created_at,
    updatedAt: o.updated_at, items, history, pendingDelete: pending,
  };
}

type OrderDetail = Awaited<ReturnType<typeof getOrder>>;

/** What employees see of an order: no wholesale prices, items cost or courier cost. */
export function staffDetail(o: OrderDetail) {
  const { deliveryCost: _c, itemsCost: _i, items, ...rest } = o;
  return {
    ...rest,
    items: items.map(({ unitWholesalePrice: _w, ...i }) => i),
  };
}

/** Delete requests; orderId narrows to one order, requestedBy to one employee's own requests. */
export async function approvals(status: string | null, orderId: number | null, requestedBy: number | null) {
  const rows = await query<any>(
    `SELECT a.*, o.order_no, r.full_name AS requested_by_name, d.full_name AS decided_by_name
     FROM approval_requests a
     LEFT JOIN orders o ON o.id = a.order_id
     LEFT JOIN users r ON r.id = a.requested_by
     LEFT JOIN users d ON d.id = a.decided_by
     WHERE (:status IS NULL OR a.status = :status)
       AND (:orderId IS NULL OR a.order_id = :orderId)
       AND (:requestedBy IS NULL OR a.requested_by = :requestedBy)
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT 200`,
    { status: blankToNull(status), orderId, requestedBy },
  );
  return rows.map((r) => ({
    id: r.id, type: r.type, orderId: r.order_id, orderNo: r.order_no, requestedByName: r.requested_by_name,
    reason: r.reason, status: r.status, decidedByName: r.decided_by_name, decisionNote: r.decision_note,
    createdAt: r.created_at, decidedAt: r.decided_at ?? null,
  }));
}

/** Delete requests one employee filed, newest first (their own "my requests" list). */
export async function requestsBy(userId: number) {
  return (await approvals(null, null, userId)).slice(0, 20);
}

/** Pieces that can be put on an order: products not deleted, any stock level (the picker shows "sold out"). */
async function variantOptions(q: string | null) {
  const rows = await query<any>(
    `SELECT v.id, v.product_id, p.name, v.color, v.size, v.stock_qty, p.sale_price, p.status,
            (SELECT im.url FROM product_images im WHERE im.product_id = p.id
              ORDER BY (im.color = v.color) DESC, (im.kind = 'FRONT') DESC, im.sort_order, im.id
              LIMIT 1) AS image_url
     FROM product_variants v
     JOIN products p ON p.id = v.product_id AND p.deleted_at IS NULL
     WHERE :q IS NULL OR p.name LIKE :q
        OR v.color LIKE :q OR v.sku LIKE :q
     ORDER BY (v.stock_qty > 0) DESC, p.name, v.color, v.size
     LIMIT 60`,
    { q: likeContains(q == null ? "" : q.trim()) },
  );
  return rows.map((r) => ({
    variantId: r.id, productId: r.product_id, productName: r.name, color: r.color, size: r.size,
    stockQty: r.stock_qty, salePrice: r.sale_price, imageUrl: r.image_url, productStatus: r.status,
  }));
}

async function meta() {
  const settings: Record<string, string> = {};
  for (const r of await query<any>(
    "SELECT `key`, value FROM app_settings WHERE `key` IN ('delivery_fee', 'cliq_alias', 'store_whatsapp')",
  )) settings[r.key] = r.value;
  const campaigns = (await query<any>(
    "SELECT id, name, platform FROM ad_campaigns ORDER BY start_date DESC, id DESC LIMIT 100",
  )).map((r) => ({ id: r.id, name: r.name + (r.platform === "FACEBOOK" ? " · فيسبوك" : " · إنستغرام") }));
  const staff = (await query<any>(
    `SELECT id, full_name FROM users
     WHERE role IN ('ADMIN', 'EMPLOYEE') AND deleted_at IS NULL ORDER BY role, full_name`,
  )).map((r) => ({ id: r.id, name: r.full_name }));
  return {
    deliveryFee: deliveryFee(settings.delivery_fee), cliqAlias: blankToNull(settings.cliq_alias),
    storeWhatsapp: blankToNull(settings.store_whatsapp), campaigns, staff,
  };
}

// ---------------------------------------------------------------- writes

type Item = { variantId: number; qty: number };

async function createOrder(r: any, actor: AuthUser) {
  const phone = checkPhone(r.phone);
  await checkCampaign(r.adCampaignId);
  const fee = r.deliveryFee != null ? round2(r.deliveryFee) : deliveryFee(await setting("delivery_fee"));
  const orderId = await insertOrder({
    source: actor.role === "ADMIN" ? "ADMIN" : "EMPLOYEE", createdBy: actor.id, customerId: await customerIdFor(phone),
    campaignId: r.adCampaignId ?? null, customerName: r.customerName, phone, governorate: r.governorate,
    address: r.address, deliveryDate: r.deliveryDate ?? null, method: r.paymentMethod, fee, notes: r.notes,
    items: r.items, storefront: false, expectedItemsTotal: null,
  }, "إنشاء الطلب");
  return getOrder(orderId);
}

/**
 * Checkout on the website. The caller has already checked the phone is allowed and under the open-order limit,
 * inside the same transaction. Only ACTIVE products in active categories can be bought, the fee always comes
 * from settings, and when expectedItemsTotal is given the order is refused if the prices changed meanwhile.
 */
export async function createFromWebsite(
  customerName: string, phone: string, governorate: string, address: string, method: string,
  notes: string | null, items: Item[], customerId: number | null, expectedItemsTotal: number | null,
): Promise<number> {
  return insertOrder({
    source: "WEBSITE", createdBy: null, customerId, campaignId: null, customerName, phone: checkPhone(phone),
    governorate, address, deliveryDate: null, method, fee: deliveryFee(await setting("delivery_fee")), notes, items,
    storefront: true, expectedItemsTotal,
  }, "طلب من الموقع");
}

type Draft = {
  source: string; createdBy: number | null; customerId: number | null; campaignId: number | null;
  customerName: string; phone: string; governorate: string; address: string; deliveryDate: string | null;
  method: string; fee: number; notes: string | null; items: Item[]; storefront: boolean;
  expectedItemsTotal: number | null;
};

async function insertOrder(d: Draft, historyNote: string): Promise<number> {
  const wanted = mergeItems(d.items);
  const locked = await lock([...wanted.keys()]);
  const products = await productsOf([...locked.values()]);
  // check everything before touching anything, so the error names every short piece at once
  const short: string[] = [];
  for (const [vid, qty] of wanted) {
    const v = locked.get(vid)!;
    const p = products.get(v.product_id)!;
    if (d.storefront && (p.deleted || !p.onSale)) throw conflict(`القطعة "${p.name}" لم تعد متوفرة`);
    if (p.deleted) throw bad(`الموديل "${p.name}" محذوف ولا يمكن طلبه`);
    if (v.stock_qty < qty) short.push(shortMessage(p.name, v, v.stock_qty));
  }
  if (short.length) throw conflict(short.join("، "));
  let itemsTotal = 0;
  for (const [vid, qty] of wanted) itemsTotal += products.get(locked.get(vid)!.product_id)!.salePrice * qty;
  itemsTotal = round2(itemsTotal);
  if (d.expectedItemsTotal != null && round2(d.expectedItemsTotal) !== itemsTotal) {
    throw conflict("تغيّر سعر بعض القطع. راجعي السلة قبل تأكيد الطلب");
  }
  const status = d.method === "CLIQ" ? "PENDING_PAYMENT" : "PREPARING";
  const payment = d.method === "CLIQ" ? "AWAITING_TRANSFER" : "UNPAID";
  const orderId = await insert(
    `INSERT INTO orders (order_no, source, customer_id, created_by, ad_campaign_id, customer_name, phone,
                         governorate, address, delivery_date, status, payment_method, payment_status,
                         items_total, delivery_fee, grand_total, notes)
     VALUES (:no, :source, :customerId, :createdBy, :campaign, :name, :phone, :gov, :address, :deliveryDate,
             :status, :method, :payment, :itemsTotal, :fee, :grand, :notes)`,
    {
      no: await nextOrderNo(), source: d.source, customerId: d.customerId, createdBy: d.createdBy,
      campaign: d.campaignId, name: d.customerName.trim(), phone: d.phone, gov: d.governorate.trim(),
      address: d.address.trim(), deliveryDate: d.deliveryDate, status, method: d.method, payment,
      itemsTotal, fee: d.fee, grand: round2(itemsTotal + d.fee), notes: blankToNull(d.notes),
    },
  );
  for (const [vid, qty] of wanted) {
    const v = locked.get(vid)!;
    await insertItem(orderId, v, products.get(v.product_id)!, qty);
    await moveStock(v, -qty, "ORDER_CREATED", orderId, d.createdBy, null);
  }
  await history(orderId, null, status, d.createdBy, historyNote);
  return orderId;
}

async function updateOrder(id: number, r: any, actor: AuthUser) {
  const o = await findOrder(id, true);
  if (!editable(o.status)) {
    throw conflict("لا يمكن تعديل الطلب بعد شحنه. يمكن فقط تغيير الحالة أو الدفع أو ملاحظات التوصيل.");
  }
  const phone = checkPhone(r.phone);
  await checkCampaign(r.adCampaignId);
  // ---- items: work out the difference per variant and move only that ----
  const old = new Map<number, { id: number; qty: number }>();
  for (const i of await query<any>("SELECT * FROM order_items WHERE order_id = :id", { id })) {
    old.set(i.variant_id, { id: i.id, qty: i.qty });
  }
  const wanted = mergeItems(r.items);
  const all = [...new Set([...old.keys(), ...wanted.keys()])].sort((a, b) => a - b);
  const locked = await lock(all);
  const products = await productsOf([...locked.values()]);
  const short: string[] = [];
  for (const vid of wanted.keys()) {
    const v = locked.get(vid)!;
    const p = products.get(v.product_id)!;
    const extra = wanted.get(vid)! - (old.get(vid)?.qty ?? 0);
    // a deleted model can stay on the order or be reduced, but no more of it can be taken
    if (p.deleted && extra > 0) throw bad(`الموديل "${p.name}" محذوف ولا يمكن زيادة كميته`);
    if (extra > v.stock_qty) short.push(shortMessage(p.name, v, v.stock_qty));
  }
  if (short.length) throw conflict(short.join("، "));
  const changes: Record<string, unknown>[] = [];
  for (const vid of all) {
    const v = locked.get(vid)!;
    const before = old.get(vid);
    const oldQty = before?.qty ?? 0;
    const newQty = wanted.get(vid) ?? 0;
    if (oldQty === newQty) continue;
    if (!before) await insertItem(id, v, products.get(v.product_id)!, newQty);
    else if (newQty === 0) await update("DELETE FROM order_items WHERE id = :i", { i: before.id });
    // keep the price the customer was quoted; only the quantity changes
    else await update("UPDATE order_items SET qty = :q WHERE id = :i", { q: newQty, i: before.id });
    await moveStock(v, oldQty - newQty, "ORDER_EDITED", id, actor.id, null);
    changes.push({ variantId: vid, from: oldQty, to: newQty });
  }
  // ---- payment method: follow the same start rules as a new order ----
  let status = o.status;
  let payment = o.payment_status;
  if (r.paymentMethod !== o.payment_method) {
    if (o.payment_status === "PAID") throw conflict("الطلب مدفوع، لا يمكن تغيير طريقة الدفع");
    payment = r.paymentMethod === "CLIQ" ? "AWAITING_TRANSFER" : "UNPAID";
    if (r.paymentMethod === "COD" && status === "PENDING_PAYMENT") {
      status = "PREPARING";
      await history(id, o.status, status, actor.id, "تغيير طريقة الدفع إلى الدفع عند الاستلام");
    }
  }
  const itemsTotal = Number(await value(
    "SELECT COALESCE(SUM(qty * unit_sale_price), 0) FROM order_items WHERE order_id = :id", { id },
  ));
  await update(
    `UPDATE orders SET customer_name = :name, phone = :phone, governorate = :gov, address = :address,
            delivery_date = :deliveryDate, payment_method = :method, payment_status = :payment,
            status = :status, ad_campaign_id = :campaign, notes = :notes,
            -- a website order stays with the account it was placed from (or none, for a guest):
            -- re-linking by phone would leak it into whoever registered that number
            customer_id = CASE WHEN source = 'WEBSITE' THEN customer_id ELSE :customerId END,
            items_total = :itemsTotal, delivery_fee = COALESCE(:fee, delivery_fee),
            grand_total = :itemsTotal + COALESCE(:fee, delivery_fee), updated_at = now()
     WHERE id = :id`,
    {
      id, name: r.customerName.trim(), phone, gov: r.governorate.trim(), address: r.address.trim(),
      deliveryDate: r.deliveryDate ?? null, method: r.paymentMethod, payment, status,
      campaign: r.adCampaignId ?? null, notes: blankToNull(r.notes), customerId: await customerIdFor(phone),
      itemsTotal, fee: r.deliveryFee == null ? null : round2(r.deliveryFee),
    },
  );
  await audit(actor.id, "ORDER_EDITED", "order", id, { orderNo: o.order_no, items: changes });
  return getOrder(id);
}

async function changeStatus(id: number, r: any, actor: AuthUser) {
  const o = await findOrder(id, true);
  if (r.status === o.status) return getOrder(id);
  if (!nextStatuses(o.status).includes(r.status)) {
    throw conflict(`لا يمكن نقل الطلب من "${label(o.status)}" إلى "${label(r.status)}"`);
  }
  if (stockReturned(r.status)) {
    const reason = r.status === "CANCELLED" ? "ORDER_CANCELLED" : r.status === "RETURNED" ? "RETURNED" : "REFUSED";
    await restoreStock(id, reason, actor.id, blankToNull(r.note));
  }
  await update("UPDATE orders SET status = :s, updated_at = now() WHERE id = :id", { s: r.status, id });
  await history(id, o.status, r.status, actor.id, blankToNull(r.note));
  return getOrder(id);
}

async function changePayment(id: number, r: any, actor: AuthUser) {
  const o = await findOrder(id, true);
  // owner's rule: staff may confirm a payment, only the admin can take a confirmation back
  if (actor.role !== "ADMIN" && o.payment_status === "PAID" && r.paymentStatus !== "PAID") {
    throw new HttpError(403, "التراجع عن تأكيد الدفع للمدير فقط");
  }
  if (o.payment_method === "COD" && r.paymentStatus === "AWAITING_TRANSFER") throw bad('"بانتظار التحويل" خاص بطلبات كليك');
  if (o.payment_method === "CLIQ" && r.paymentStatus === "UNPAID") throw bad('طلبات كليك تكون "بانتظار التحويل" أو "مدفوع"');
  const proof = r.proofUrl == null ? o.payment_proof_url : blankToNull(r.proofUrl);
  if (proof != null && !proof.startsWith("https://") && !proof.startsWith("http://")) {
    throw bad("رابط إثبات التحويل يجب أن يبدأ بـ https://");
  }
  await update("UPDATE orders SET payment_status = :p, payment_proof_url = :proof, updated_at = now() WHERE id = :id", {
    p: r.paymentStatus, proof, id,
  });
  // a confirmed CliQ transfer releases the order to the packing table
  if (r.paymentStatus === "PAID" && o.status === "PENDING_PAYMENT") {
    await update("UPDATE orders SET status = 'PREPARING' WHERE id = :id", { id });
    await history(id, o.status, "PREPARING", actor.id, "تم تأكيد التحويل");
  }
  if (r.paymentStatus !== o.payment_status) {
    await audit(actor.id, "ORDER_PAYMENT", "order", id, { orderNo: o.order_no, from: o.payment_status, to: r.paymentStatus });
  }
  return getOrder(id);
}

/** Courier notes and the courier's charge to the store. Allowed at any status (they arrive after shipping). */
async function changeDelivery(id: number, r: any) {
  await findOrder(id, true);
  await update("UPDATE orders SET delivery_notes = :notes, delivery_cost = :cost, updated_at = now() WHERE id = :id", {
    notes: blankToNull(r.deliveryNotes), cost: r.deliveryCost == null ? null : round2(r.deliveryCost), id,
  });
  return getOrder(id);
}

/** Staff version of the delivery card: courier notes only. delivery_cost feeds the profit, so it stays admin-only. */
async function changeDeliveryNotes(id: number, notes: string | null) {
  await findOrder(id, true);
  await update("UPDATE orders SET delivery_notes = :notes, updated_at = now() WHERE id = :id", { notes: blankToNull(notes), id });
  return getOrder(id);
}

/** Admin: deletes now. Employee: files a DELETE_ORDER request. True when deleted, false when a request was filed. */
async function deleteOrder(id: number, reason: string | null, actor: AuthUser): Promise<boolean> {
  const o = await findOrder(id, true);
  if (actor.role === "ADMIN") {
    await softDelete(o, actor.id, blankToNull(reason));
    // anything still waiting on this order is settled by the admin's own delete
    await update(
      `UPDATE approval_requests SET status = 'APPROVED', decided_by = :u, decided_at = now(),
              decision_note = 'حذفه المدير مباشرة'
       WHERE order_id = :id AND status = 'PENDING'`, { u: actor.id, id },
    );
    return true;
  }
  if ((await approvals("PENDING", id, null)).length) throw conflict("يوجد طلب حذف لهذا الطلب بانتظار موافقة المدير");
  if (blankToNull(reason) == null) throw bad("اكتب سبب الحذف ليراه المدير");
  await update(
    `INSERT INTO approval_requests (type, order_id, requested_by, reason)
     VALUES ('DELETE_ORDER', :id, :u, :reason)`, { id, u: actor.id, reason: reason!.trim() },
  );
  return false;
}

async function decide(approvalId: number, r: any, admin: AuthUser) {
  const row = await one<any>("SELECT order_id, status FROM approval_requests WHERE id = :id FOR UPDATE", { id: approvalId });
  if (!row) throw notFound("طلب الموافقة غير موجود");
  if (row.status !== "PENDING") throw conflict("تم البت في هذا الطلب مسبقاً");
  const orderId = Number(row.order_id);
  if (r.approve) {
    const o = await one<any>("SELECT * FROM orders WHERE id = :id FOR UPDATE", { id: orderId });
    if (!o) throw notFound("الطلب غير موجود");
    if (o.deleted_at == null) await softDelete(o, admin.id, "موافقة على طلب حذف #" + approvalId);
  }
  await update(
    `UPDATE approval_requests SET status = :s, decided_by = :u, decision_note = :note, decided_at = now()
     WHERE id = :id`,
    { s: r.approve ? "APPROVED" : "REJECTED", u: admin.id, note: blankToNull(r.note), id: approvalId },
  );
  await audit(admin.id, r.approve ? "APPROVAL_APPROVED" : "APPROVAL_REJECTED", "approval_request", approvalId, { orderId });
  return (await approvals(null, orderId, null)).find((a) => a.id === approvalId)!;
}

// ---------------------------------------------------------------- helpers

async function softDelete(o: any, actorId: number, reason: string | null) {
  // pieces still "out" with the order go back on the shelf; cancelled/returned ones already did
  if (!stockReturned(o.status)) await restoreStock(o.id, "ORDER_DELETED", actorId, reason);
  await update("UPDATE orders SET deleted_at = now(), updated_at = now() WHERE id = :id", { id: o.id });
  await audit(actorId, "ORDER_DELETED", "order", o.id, reason == null ? { orderNo: o.order_no } : { orderNo: o.order_no, reason });
}

async function restoreStock(orderId: number, reason: string, actorId: number | null, note: string | null) {
  const qty = new Map<number, number>();
  for (const r of await query<any>("SELECT variant_id, qty FROM order_items WHERE order_id = :id", { id: orderId })) {
    qty.set(r.variant_id, (qty.get(r.variant_id) ?? 0) + r.qty);
  }
  const ids = [...qty.keys()].sort((a, b) => a - b);
  const locked = await lock(ids);
  for (const vid of ids) await moveStock(locked.get(vid)!, qty.get(vid)!, reason, orderId, actorId, note);
}

type Variant = { id: number; product_id: number; color: string; size: string; stock_qty: number };

async function moveStock(v: Variant, delta: number, reason: string, orderId: number | null, actorId: number | null, note: string | null) {
  if (delta === 0) return;
  const newQty = v.stock_qty + delta;
  if (newQty < 0) throw conflict("لا يمكن أن ينزل المخزون تحت الصفر");
  v.stock_qty = newQty;
  await update("UPDATE product_variants SET stock_qty = :q, version = version + 1 WHERE id = :id", { q: newQty, id: v.id });
  await update(
    `INSERT INTO stock_movements (variant_id, delta, reason, order_id, created_by, note)
     VALUES (:v, :d, :reason, :o, :by, :note)`,
    { v: v.id, d: delta, reason, o: orderId, by: actorId, note },
  );
}

/**
 * SELECT ... FOR UPDATE in id order: two orders taking the same pieces wait for each other instead of
 * both reading the old stock, and the fixed order means they can't deadlock.
 */
async function lock(ids: number[]): Promise<Map<number, Variant>> {
  const m = new Map<number, Variant>();
  if (!ids.length) return m;
  const unique = [...new Set(ids)].sort((a, b) => a - b);
  const rows = await query<Variant>("SELECT * FROM product_variants WHERE id IN (:ids) ORDER BY id FOR UPDATE", { ids: unique });
  if (rows.length !== unique.length) throw bad("أحد المتغيرات المختارة غير موجود");
  for (const v of rows) m.set(v.id, v);
  return m;
}

type ProductRow = { name: string; salePrice: number; wholesalePrice: number; deleted: boolean; onSale: boolean };

async function productsOf(vs: Variant[]): Promise<Map<number, ProductRow>> {
  const m = new Map<number, ProductRow>();
  const ids = [...new Set(vs.map((v) => v.product_id))];
  if (!ids.length) return m;
  for (const r of await query<any>(
    `SELECT p.id, p.name, p.sale_price, p.wholesale_price, p.deleted_at,
            (p.status = 'ACTIVE' AND c.active) AS on_sale
     FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id IN (:ids)`, { ids },
  )) {
    m.set(r.id, {
      name: r.name, salePrice: r.sale_price, wholesalePrice: r.wholesale_price,
      deleted: r.deleted_at != null, onSale: bool(r.on_sale),
    });
  }
  return m;
}

async function insertItem(orderId: number, v: Variant, p: ProductRow, qty: number) {
  await update(
    `INSERT INTO order_items (order_id, variant_id, product_name, color, size, qty, unit_sale_price, unit_wholesale_price)
     VALUES (:o, :v, :name, :color, :size, :qty, :sale, :wholesale)`,
    { o: orderId, v: v.id, name: p.name, color: v.color, size: v.size, qty, sale: p.salePrice, wholesale: p.wholesalePrice },
  );
}

async function history(orderId: number, from: string | null, to: string, actorId: number | null, note: string | null) {
  await update(
    `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note)
     VALUES (:o, :from, :to, :u, :note)`,
    { o: orderId, from, to, u: actorId, note },
  );
}

/** A-YYMMDD-NNN. The upsert takes a row lock on today's counter, so concurrent orders get different numbers. */
async function nextOrderNo(): Promise<string> {
  const today = todayAmman();
  // LAST_INSERT_ID(x) remembers x for this connection, so the SELECT reads back the number this upsert set.
  await update(
    `INSERT INTO order_day_counters (day, \`last_value\`) VALUES (:d, LAST_INSERT_ID(1))
     ON DUPLICATE KEY UPDATE \`last_value\` = LAST_INSERT_ID(\`last_value\` + 1)`, { d: today },
  );
  const n = Number(await value("SELECT LAST_INSERT_ID()"));
  return "A-" + today.slice(2).replace(/-/g, "") + "-" + String(n).padStart(3, "0");
}

function mergeItems(items: Item[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const i of items) m.set(i.variantId, (m.get(i.variantId) ?? 0) + i.qty);
  for (const q of m.values()) if (q > 99) throw bad("الحد الأقصى 99 قطعة لكل متغير");
  return new Map([...m.entries()].sort((a, b) => a[0] - b[0]));
}

async function customerIdFor(phone: string): Promise<number | null> {
  const r = await one<any>("SELECT id FROM users WHERE phone = :p AND role = 'CUSTOMER' AND deleted_at IS NULL", { p: phone });
  return r ? r.id : null;
}

async function checkCampaign(id: number | null | undefined) {
  if (id == null) return;
  const n = Number(await value("SELECT COUNT(*) FROM ad_campaigns WHERE id = :id", { id }));
  if (!n) throw bad("الحملة الإعلانية غير موجودة");
}

export async function setting(key: string): Promise<string | null> {
  const r = await one<any>("SELECT value FROM app_settings WHERE `key` = :k", { k: key });
  return r ? r.value : null;
}

export function deliveryFee(raw: string | null | undefined): number {
  if (raw == null || raw.trim() === "") return 0;
  const t = raw.trim();
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return 0;
  return round2(Number(t));
}

function shortMessage(product: string, v: Variant, available: number) {
  return `${product} (${v.color} / ${v.size}): المتوفر ${available} فقط`;
}

// ---------------------------------------------------------------- routes

function listArgs(c: import("../router").Ctx, source: string | null): ListArgs {
  return {
    q: c.q("q"), status: c.q("status"), paymentStatus: c.q("paymentStatus"), source,
    createdBy: c.qInt("createdBy"), from: c.qDate("from"), to: c.qDate("to"),
    deletePending: c.qBool("deletePending", false)!, newWebsite: c.qBool("newWebsite", false)!,
    page: c.qInt("page", 0)!, size: c.qInt("size", 25)!,
  };
}

// admin
api.get("/api/admin/orders", async (c) => list(listArgs(c, c.q("source"))));
api.get("/api/admin/orders/meta", () => meta());
api.get("/api/admin/orders/variant-options", async (c) => variantOptions(c.q("q")));
api.get("/api/admin/orders/{id}", async (c) => getOrder(c.id()));
api.post("/api/admin/orders", async (c) => createOrder(parse(await c.body(), ORDER_REQUEST), c.me));
api.put("/api/admin/orders/{id}", async (c) => {
  const id = c.id();
  return updateOrder(id, parse(await c.body(), ORDER_REQUEST), c.me);
});
api.post("/api/admin/orders/{id}/status", async (c) => {
  const id = c.id();
  return changeStatus(id, parse(await c.body(), STATUS_REQUEST), c.me);
});
api.post("/api/admin/orders/{id}/payment", async (c) => {
  const id = c.id();
  return changePayment(id, parse(await c.body(), PAYMENT_REQUEST), c.me);
});
api.post("/api/admin/orders/{id}/delivery", async (c) => {
  const id = c.id();
  return changeDelivery(id, parse(await c.body(), DELIVERY_REQUEST));
});
/** POST rather than DELETE so the reason can travel in a body. */
api.post("/api/admin/orders/{id}/delete", async (c) => {
  const id = c.id();
  const raw = await c.bodyOptional();
  const r = raw === undefined ? null : parse<any>(raw, DELETE_REQUEST);
  return { deleted: await deleteOrder(id, r?.reason ?? null, c.me) };
});
api.get("/api/admin/approvals", async (c) => approvals(c.q("status"), null, null));
api.post("/api/admin/approvals/{id}/decision", async (c) => {
  const id = c.id();
  return decide(id, parse(await c.body(), DECISION_REQUEST), c.me);
});

// staff (employees and admins): no wholesale prices or courier cost; a delete becomes a request
api.get("/api/staff/orders", async (c) => list(listArgs(c, null)));
/** History of a phone number, shown while entering a new order. POST so the number stays out of URLs and logs. */
api.post("/api/staff/orders/phone-check", async (c) => {
  const r = parse<any>(await c.body(), { phone: S.str() });
  return phoneCheck(r.phone ?? "");
});
/** Website orders nobody on the team has looked at yet: the badge on the orders link polls this. */
api.get("/api/staff/orders/new-website", () => newWebsiteOrders());
api.get("/api/staff/orders/meta", () => meta());
api.get("/api/staff/orders/variant-options", async (c) => variantOptions(c.q("q")));
api.get("/api/staff/orders/{id}", async (c) => staffDetail(await getOrder(c.id())));
api.post("/api/staff/orders", async (c) => staffDetail(await createOrder(parse(await c.body(), ORDER_REQUEST), c.me)));
api.put("/api/staff/orders/{id}", async (c) => {
  const id = c.id();
  return staffDetail(await updateOrder(id, parse(await c.body(), ORDER_REQUEST), c.me));
});
api.post("/api/staff/orders/{id}/status", async (c) => {
  const id = c.id();
  return staffDetail(await changeStatus(id, parse(await c.body(), STATUS_REQUEST), c.me));
});
api.post("/api/staff/orders/{id}/payment", async (c) => {
  const id = c.id();
  return staffDetail(await changePayment(id, parse(await c.body(), PAYMENT_REQUEST), c.me));
});
api.post("/api/staff/orders/{id}/delivery", async (c) => {
  const id = c.id();
  const r = parse<any>(await c.body(), { deliveryNotes: S.str({ size: [0, 1000] }) });
  return staffDetail(await changeDeliveryNotes(id, r.deliveryNotes));
});
/** An employee's delete is filed for the admin to approve; {"deleted": false} tells the screen so. */
api.post("/api/staff/orders/{id}/delete", async (c) => {
  const id = c.id();
  const raw = await c.bodyOptional();
  const r = raw === undefined ? null : parse<any>(raw, DELETE_REQUEST);
  return { deleted: await deleteOrder(id, r?.reason ?? null, c.me) };
});
