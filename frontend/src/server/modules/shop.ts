import { api } from "../router";
import { hashPassword, signToken } from "../auth";
import { insert, one, query, update, value } from "../db";
import { HttpError, bad, conflict, notFound } from "../http";
import { parse, S } from "../validate";
import { blankToNull, bool, likeContains, normalizePhone, round2 } from "../util";
import { createFromWebsite, deliveryFee } from "./orders";

/**
 * The customer side: catalog reads, checkout, order tracking and customer accounts. Every answer is built from
 * columns that are safe to show the public: no wholesale prices, delivery cost, staff names or internal notes.
 */

export const GOVERNORATES = [
  "عمّان", "إربد", "الزرقاء", "البلقاء", "مادبا", "جرش", "عجلون", "المفرق", "الكرك", "الطفيلة", "معان", "العقبة",
];
/** Customers never see the real count above this; enough to choose a quantity. */
const AVAILABLE_CAP = 10;
/** Open = the parcel has not reached its end yet. */
const OPEN_STATUSES = "('PENDING_PAYMENT', 'PREPARING', 'SHIPPED')";

/** Same folding on both sides of a search: hamza forms → ا, ة → ه, ى → ي, tatweel dropped. */
const FOLD_FROM = "أإآٱةىـ";
const FOLD_TO = "ااااهي";

/** SQL for fold(): MySQL has no translate(), so one REPLACE per letter (a letter with no partner is dropped). */
export function foldSql(expr: string): string {
  let sql = expr;
  for (let i = 0; i < FOLD_FROM.length; i++) {
    const to = i < FOLD_TO.length ? FOLD_TO[i] : "";
    sql = `REPLACE(${sql}, '${FOLD_FROM[i]}', '${to}')`;
  }
  return sql;
}

export function fold(raw: string | null): string | null {
  if (raw == null) return null;
  let out = "";
  for (const c of raw.trim().toLowerCase()) {
    const i = FOLD_FROM.indexOf(c);
    if (i < 0) out += c;
    else if (i < FOLD_TO.length) out += FOLD_TO[i];
  }
  return out;
}

/** The list's spelling of a governorate typed with or without shadda/hamza ("عمان" → "عمّان"), or null. */
export function governorate(raw: string): string | null {
  const strip = (s: string) => s.replace(/[ً-ْ]/g, "");
  const typed = fold(strip(raw));
  return GOVERNORATES.find((g) => fold(strip(g)) === typed) ?? null;
}

/** First image of a product, preferring the front shot. */
const FIRST_IMAGE = `(SELECT im.url FROM product_images im WHERE im.product_id = p.id
  ORDER BY (im.kind = 'FRONT') DESC, im.sort_order, im.id LIMIT 1)`;

async function settings(): Promise<Record<string, string>> {
  const s: Record<string, string> = {};
  for (const r of await query<any>("SELECT `key`, value FROM app_settings")) s[r.key] = r.value;
  return s;
}

async function isBlocked(phone: string): Promise<boolean> {
  return Number(await value("SELECT COUNT(*) FROM blocked_phones WHERE phone = :p", { p: phone })) > 0;
}

function checkPhone(raw: string): string {
  const p = normalizePhone(raw);
  if (!/^07\d{8}$/.test(p)) throw bad("رقم الهاتف يجب أن يكون بصيغة 07XXXXXXXX");
  return p;
}

// ---------------------------------------------------------------- catalog

async function categories() {
  return (await query<any>("SELECT c.id, c.name, c.slug FROM categories c WHERE c.active ORDER BY c.sort_order, c.id"))
    .map((c) => ({ id: c.id, name: c.name, slug: c.slug }));
}

async function meta() {
  const s = await settings();
  return {
    deliveryFee: deliveryFee(s.delivery_fee), cliqAlias: blankToNull(s.cliq_alias),
    storeWhatsapp: blankToNull(s.store_whatsapp), governorates: GOVERNORATES, categories: await categories(),
  };
}

/**
 * Products on sale. category = slug (unknown slug → empty page), q = name/description/colour search,
 * sort = new (default) | price_asc | price_desc. Sold-out pieces always come after the ones in stock.
 */
async function products(category: string | null, q: string | null, sort: string | null, page: number, size: number) {
  const safeSize = Math.min(Math.max(size, 1), 48);
  const safePage = Math.max(page, 0);
  const order = sort === "price_asc" ? "p.sale_price ASC, p.id DESC"
    : sort === "price_desc" ? "p.sale_price DESC, p.id DESC" : "p.created_at DESC, p.id DESC";
  const where = `
    FROM products p JOIN categories c ON c.id = p.category_id AND c.active
    WHERE p.deleted_at IS NULL AND p.status = 'ACTIVE'
      AND (:category IS NULL OR c.slug = :category)
      AND (:q IS NULL
           OR ${foldSql("lower(p.name)")} LIKE :q
           OR ${foldSql("lower(COALESCE(p.description, ''))")} LIKE :q
           OR ${foldSql("lower(c.name)")} LIKE :q
           OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id
                      AND ${foldSql("lower(v.color)")} LIKE :q))`;
  const p = { category: blankToNull(category), q: likeContains(fold(q)), limit: safeSize, offset: safePage * safeSize };
  const total = Number(await value(`SELECT COUNT(*) ${where}`, p));
  const rows = await query<any>(
    `SELECT p.id, p.name, p.sale_price, c.slug, c.name AS category_name,
            ${FIRST_IMAGE} AS image_url,
            (SELECT im.url FROM product_images im WHERE im.product_id = p.id
              ORDER BY (im.kind = 'FRONT') DESC, im.sort_order, im.id LIMIT 1 OFFSET 1) AS hover_url,
            (SELECT GROUP_CONCAT(DISTINCT v.color ORDER BY v.color SEPARATOR '|') FROM product_variants v WHERE v.product_id = p.id) AS colors,
            EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.stock_qty > 0) AS in_stock
     ${where} ORDER BY in_stock DESC, ${order} LIMIT :limit OFFSET :offset`, p,
  );
  return {
    items: rows.map((r) => ({
      id: r.id, name: r.name, salePrice: r.sale_price, categorySlug: r.slug, categoryName: r.category_name,
      imageUrl: r.image_url, hoverImageUrl: r.hover_url,
      colors: r.colors == null || r.colors === "" ? [] : String(r.colors).split("|"), inStock: bool(r.in_stock),
    })),
    total, page: safePage, size: safeSize,
  };
}

async function product(id: number) {
  const base = await one<any>(
    `SELECT p.id, p.name, p.description, p.sale_price, c.id AS cid, c.name AS cname, c.slug
     FROM products p JOIN categories c ON c.id = p.category_id AND c.active
     WHERE p.id = :id AND p.deleted_at IS NULL AND p.status = 'ACTIVE'`, { id },
  );
  if (!base) throw notFound("هذه القطعة غير متوفرة");
  const images = (await query<any>(
    `SELECT kind, color, url FROM product_images WHERE product_id = :id
     ORDER BY (kind = 'FRONT') DESC, sort_order, id`, { id },
  )).map((r) => ({ kind: r.kind, color: r.color, url: r.url }));
  const variants = (await query<any>(
    `SELECT id, color, size, stock_qty, low_stock_threshold FROM product_variants WHERE product_id = :id
     ORDER BY color,
              CASE upper(size) WHEN 'XS' THEN 1 WHEN 'S' THEN 2 WHEN 'M' THEN 3 WHEN 'L' THEN 4
                   WHEN 'XL' THEN 5 WHEN 'XXL' THEN 6 WHEN '2XL' THEN 6 WHEN 'XXXL' THEN 7 WHEN '3XL' THEN 7
                   ELSE 50 END,
              size, id`, { id },
  )).map((r) => ({
    id: r.id, color: r.color, size: r.size, available: Math.min(r.stock_qty, AVAILABLE_CAP),
    lowStock: r.stock_qty > 0 && r.stock_qty <= r.low_stock_threshold,
  }));
  return {
    id: base.id, name: base.name, description: base.description, salePrice: base.sale_price,
    category: { id: base.cid, name: base.cname, slug: base.slug }, images, variants,
    inStock: variants.some((v) => v.available > 0),
  };
}

// ---------------------------------------------------------------- checkout and tracking

/**
 * Places a website order. Blocked phones are refused, and one phone may have at most max_open_orders website
 * orders open at once. A row lock on the phone makes two quick submits from the same number wait for each other.
 */
async function checkout(r: any, customerId: number | null) {
  const phone = checkPhone(r.phone);
  const gov = governorate(r.governorate);
  if (gov == null) throw bad("اختاري المحافظة من القائمة");
  // one checkout per phone at a time: the row lock is held until this transaction ends
  await update("INSERT IGNORE INTO checkout_locks (phone) VALUES (:p)", { p: phone });
  await one("SELECT 1 FROM checkout_locks WHERE phone = :p FOR UPDATE", { p: phone });
  if (await isBlocked(phone)) {
    throw new HttpError(403, "لا يمكن استقبال طلبات من هذا الرقم عبر الموقع. تواصلي معنا على واتساب.");
  }
  const limit = await maxOpenOrders();
  if (limit > 0) {
    const open = Number(await value(
      `SELECT COUNT(*) FROM orders WHERE phone = :p AND source = 'WEBSITE' AND deleted_at IS NULL AND status IN ${OPEN_STATUSES}`,
      { p: phone },
    ));
    if (open >= limit) {
      const count = open === 1 ? "طلب واحد" : open === 2 ? "طلبان" : open <= 10 ? open + " طلبات" : open + " طلباً";
      throw conflict("لديك " + count + " قيد التنفيذ. يمكنك طلب المزيد بعد وصولها، أو تواصلي معنا على واتساب.");
    }
  }
  const expected = r.expectedItemsTotal == null ? null : round2(r.expectedItemsTotal);
  const id = await createFromWebsite(r.customerName, phone, gov, r.address, r.paymentMethod, r.notes, r.items, customerId, expected);
  return order(id);
}

/** Order number + the phone on the order. Both must match; the answer never says which one was wrong. */
async function track(r: any) {
  const row = await one<any>(
    "SELECT id FROM orders WHERE upper(order_no) = upper(:no) AND phone = :p AND deleted_at IS NULL",
    { no: r.orderNo.trim(), p: normalizePhone(r.phone) },
  );
  if (!row) throw notFound("لم نجد طلباً بهذا الرقم وهذا الهاتف");
  return order(row.id);
}

/** Website orders the customer placed while signed in, newest first. */
async function myOrders(customerId: number) {
  return (await query<any>(
    `SELECT o.order_no, o.status, o.payment_method, o.payment_status, o.grand_total, o.created_at,
            (SELECT COALESCE(SUM(i.qty), 0) FROM order_items i WHERE i.order_id = o.id) AS item_count,
            (SELECT im.url FROM order_items i JOIN product_variants v ON v.id = i.variant_id
               JOIN product_images im ON im.product_id = v.product_id
              WHERE i.order_id = o.id
              ORDER BY i.id, (im.color = i.color) DESC, (im.kind = 'FRONT') DESC, im.sort_order, im.id
              LIMIT 1) AS image_url
     FROM orders o
     WHERE o.customer_id = :c AND o.source = 'WEBSITE' AND o.deleted_at IS NULL
     ORDER BY o.created_at DESC, o.id DESC LIMIT 100`, { c: customerId },
  )).map((r) => ({
    orderNo: r.order_no, status: r.status, paymentMethod: r.payment_method, paymentStatus: r.payment_status,
    itemCount: Number(r.item_count), grandTotal: r.grand_total, createdAt: r.created_at, imageUrl: r.image_url,
  }));
}

async function myOrder(customerId: number, orderNo: string) {
  const row = await one<any>(
    `SELECT id FROM orders WHERE upper(order_no) = upper(:no) AND customer_id = :c
       AND source = 'WEBSITE' AND deleted_at IS NULL`, { no: orderNo.trim(), c: customerId },
  );
  if (!row) throw notFound("الطلب غير موجود");
  return order(row.id);
}

async function order(id: number) {
  const items = (await query<any>(
    `SELECT i.product_name, i.color, i.size, i.qty, i.unit_sale_price, v.product_id,
            (SELECT im.url FROM product_images im WHERE im.product_id = v.product_id
              ORDER BY (im.color = i.color) DESC, (im.kind = 'FRONT') DESC, im.sort_order, im.id
              LIMIT 1) AS image_url
     FROM order_items i JOIN product_variants v ON v.id = i.variant_id
     WHERE i.order_id = :id ORDER BY i.id`, { id },
  )).map((r) => ({
    productId: r.product_id, productName: r.product_name, color: r.color, size: r.size, qty: r.qty,
    unitPrice: r.unit_sale_price, lineTotal: round2(r.unit_sale_price * r.qty), imageUrl: r.image_url,
  }));
  const steps = (await query<any>(
    "SELECT to_status, changed_at FROM order_status_history WHERE order_id = :id ORDER BY changed_at, id", { id },
  )).map((r) => ({ status: r.to_status, at: r.changed_at }));
  const s = await settings();
  const o = (await one<any>("SELECT * FROM orders WHERE id = :id", { id }))!;
  const awaitingTransfer = o.payment_method === "CLIQ" && o.payment_status === "AWAITING_TRANSFER" && o.status === "PENDING_PAYMENT";
  return {
    orderNo: o.order_no, status: o.status, paymentMethod: o.payment_method, paymentStatus: o.payment_status,
    customerName: o.customer_name, phone: o.phone, governorate: o.governorate, address: o.address,
    notes: o.source === "WEBSITE" ? o.notes : null,   // staff notes stay internal
    items, itemsTotal: o.items_total, deliveryFee: o.delivery_fee, grandTotal: o.grand_total,
    createdAt: o.created_at, steps,
    cliqAlias: awaitingTransfer ? blankToNull(s.cliq_alias) : null, storeWhatsapp: blankToNull(s.store_whatsapp),
  };
}

async function maxOpenOrders(): Promise<number> {
  const raw = ((await settings()).max_open_orders ?? "0").trim();
  if (!/^[-+]?\d+$/.test(raw)) return 0;
  const n = Number(raw);
  return Number.isSafeInteger(n) && Math.abs(n) <= 2147483647 ? Math.max(0, n) : 0;
}

// ---------------------------------------------------------------- customer accounts

async function register(r: any) {
  const phone = checkPhone(r.phone);
  if (await isBlocked(phone)) throw new HttpError(403, "لا يمكن فتح حساب بهذا الرقم. تواصلي معنا على واتساب.");
  // phone is UNIQUE across all users, deleted ones included
  const taken = Number(await value("SELECT COUNT(*) FROM users WHERE phone = :p", { p: phone }));
  if (taken > 0) throw conflict("هذا الرقم لديه حساب. سجّلي الدخول بكلمة السر.");
  const fullName = r.fullName.trim();
  const id = await insert(
    "INSERT INTO users (role, full_name, phone, password_hash, phone_verified) VALUES ('CUSTOMER', :n, :p, :h, FALSE)",
    { n: fullName, p: phone, h: await hashPassword(r.password) },
  );
  return { token: signToken(id, "CUSTOMER"), role: "CUSTOMER", fullName };
}

async function profile(id: number) {
  const u = await one<any>("SELECT full_name, phone FROM users WHERE id = :id", { id });
  if (!u) throw new HttpError(401, "حدث خطأ");
  return { fullName: u.full_name, phone: u.phone };
}

// ---------------------------------------------------------------- routes

/** The public storefront: no login needed. A signed-in customer's token is still read. */
api.get("/api/public/meta", () => meta());
api.get("/api/public/categories", () => categories());
api.get("/api/public/products", async (c) =>
  products(c.q("category"), c.q("q"), c.q("sort"), c.qInt("page", 0)!, c.qInt("size", 24)!));
api.get("/api/public/products/{id}", async (c) => product(c.id()));
api.post("/api/public/orders", async (c) => {
  const r = parse(await c.body(), {
    customerName: S.str({ notBlank: true, size: [0, 120] }),
    phone: S.str({ notBlank: true, size: [0, 20] }),
    governorate: S.str({ notBlank: true, size: [0, 40] }),
    address: S.str({ notBlank: true, size: [0, 500] }),
    paymentMethod: S.enumOf(["COD", "CLIQ"], { notNull: true }),
    notes: S.str({ size: [0, 1000] }),
    items: S.list({ variantId: S.int({ notNull: true }), qty: S.int({ notNull: true, min: 1, max: 99 }) },
      { notEmpty: true, size: [0, 30] }),
    expectedItemsTotal: S.dec({ decMin: 0, digits: [7, 2] }),
  });
  const customerId = c.user && c.user.role === "CUSTOMER" ? c.user.id : null;
  return checkout(r, customerId);
});
/** POST, not GET, so the phone number never lands in a URL or a server log. */
api.post("/api/public/orders/track", async (c) =>
  track(parse(await c.body(), {
    orderNo: S.str({ notBlank: true, size: [0, 20] }),
    phone: S.str({ notBlank: true, size: [0, 20] }),
  })));
api.post("/api/public/register", async (c) =>
  register(parse(await c.body(), {
    fullName: S.str({ notBlank: true, size: [0, 120] }),
    phone: S.str({ notBlank: true, size: [0, 20] }),
    password: S.str({ notBlank: true, size: [8, 72] }),
  })));

/** A signed-in customer's own account. "My orders" lists only website orders placed while signed in. */
api.get("/api/customer/me", async (c) => profile(c.me.id));
api.put("/api/customer/me", async (c) => {
  const r = parse<any>(await c.body(), { fullName: S.str({ notBlank: true, size: [0, 120] }) });
  await update("UPDATE users SET full_name = :n WHERE id = :id", { n: r.fullName.trim(), id: c.me.id });
  return profile(c.me.id);
});
api.get("/api/customer/orders", async (c) => myOrders(c.me.id));
api.get("/api/customer/orders/{orderNo}", async (c) => myOrder(c.me.id, c.path("orderNo")));
