import { api } from "../router";
import { insert, one, query, update, value } from "../db";
import { bad, notFound } from "../http";
import { parse, S, type Schema } from "../validate";
import { audit, blankToNull, likeContains } from "../util";
import { recordPurchase } from "./finance";

export const STOCK_REASONS = [
  "ORDER_CREATED", "ORDER_CANCELLED", "ORDER_DELETED", "ORDER_EDITED",
  "RETURNED", "REFUSED", "MANUAL_ADJUST", "RESTOCK",
] as const;
const IMAGE_KINDS = ["FRONT", "BACK", "EXTRA"] as const;
const PRODUCT_STATUSES = ["ACTIVE", "HIDDEN"] as const;

// ---------------------------------------------------------------- request shapes

const price = () => S.dec({ notNull: true, decMin: 0, digits: [6, 2] });

const PRODUCT: Schema = {
  categoryId: S.int({ notNull: true }),
  name: S.str({ notBlank: true, size: [0, 160] }),
  description: S.str({ size: [0, 2000] }),
  wholesalePrice: price(),
  salePrice: price(),
  status: S.enumOf(PRODUCT_STATUSES),
};

const VARIANT: Schema = {
  color: S.str({ notBlank: true, size: [0, 40] }),
  size: S.str({ notBlank: true, size: [0, 20] }),
  sku: S.str({ size: [0, 60] }),
  initialQty: S.int({ min: 0, max: 100000 }),
  lowStockThreshold: S.int({ min: 0, max: 10000 }),
  chargeCash: S.bool(),   // first stock is a purchase from the cash box unless false
};

const VARIANT_UPDATE: Schema = {
  color: S.str({ notBlank: true, size: [0, 40] }),
  size: S.str({ notBlank: true, size: [0, 20] }),
  sku: S.str({ size: [0, 60] }),
  lowStockThreshold: S.int({ notNull: true, min: 0, max: 10000 }),
};

const IMAGE: Schema = {
  kind: S.enumOf(IMAGE_KINDS, { notNull: true }),
  color: S.str({ size: [0, 40] }),
  url: S.str({ notBlank: true, size: [0, 2000] }),
  sortOrder: S.int(),
};

const PRODUCT_CREATE: Schema = {
  ...PRODUCT,
  variants: S.list(VARIANT),
  images: S.list(IMAGE),
};

const STOCK_ADJUST: Schema = {
  delta: S.int({ notNull: true, min: -100000, max: 100000 }),
  reason: S.enumOf(STOCK_REASONS, { notNull: true }),
  note: S.str({ size: [0, 500] }),
  chargeCash: S.bool(),   // RESTOCK is a purchase from the cash box unless false
};

// ---------------------------------------------------------------- helpers

/** Trim and squeeze inner spaces, so "أسود  فاتح " and "أسود فاتح" are the same colour. */
export function clean(s: string | null): string | null {
  return s == null ? null : s.trim().replace(/\s+/g, " ");
}

export const variantDto = (v: any) => ({
  id: v.id, color: v.color, size: v.size, sku: v.sku, stockQty: v.stock_qty, lowStockThreshold: v.low_stock_threshold,
});

const imageDto = (i: any) => ({ id: i.id, kind: i.kind, color: i.color, url: i.url, sortOrder: i.sort_order });

async function findProduct(id: number) {
  const p = await one<any>("SELECT * FROM products WHERE id = :id AND deleted_at IS NULL", { id });
  if (!p) throw notFound("الموديل غير موجود");
  return p;
}

async function checkCategory(categoryId: number) {
  const n = Number(await value("SELECT COUNT(*) FROM categories WHERE id = :id", { id: categoryId }));
  if (!n) throw bad("التصنيف غير موجود");
}

// ---------------------------------------------------------------- reads

export async function categories() {
  const rows = await query<any>("SELECT id, name, slug FROM categories WHERE active = TRUE ORDER BY sort_order, id");
  return rows.map((c) => ({ id: c.id, name: c.name, slug: c.slug }));
}

async function list(q: string | null, categoryId: number | null, status: string | null) {
  const rows = await query<any>(
    `SELECT p.id, p.name, p.status, p.wholesale_price, p.sale_price,
            c.id AS category_id, c.name AS category_name,
            COALESCE(SUM(v.stock_qty), 0) AS total_stock, COUNT(v.id) AS variant_count,
            (SELECT i.url FROM product_images i WHERE i.product_id = p.id
              ORDER BY (i.kind = 'FRONT') DESC, i.sort_order, i.id LIMIT 1) AS image_url
     FROM products p
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN product_variants v ON v.product_id = p.id
     WHERE p.deleted_at IS NULL
       AND (:categoryId IS NULL OR p.category_id = :categoryId)
       AND (:status IS NULL OR p.status = :status)
       AND (:q IS NULL OR LOWER(p.name) LIKE LOWER(:q))
     GROUP BY p.id, c.id
     ORDER BY p.id DESC`,
    { categoryId, status: blankToNull(status), q: likeContains(q) },
  );
  return rows.map((r) => ({
    id: r.id, name: r.name, status: r.status, wholesalePrice: r.wholesale_price, salePrice: r.sale_price,
    categoryId: r.category_id, categoryName: r.category_name,
    totalStock: Number(r.total_stock), variantCount: Number(r.variant_count), imageUrl: r.image_url,
  }));
}

export async function productDetail(id: number) {
  const p = await findProduct(id);
  const vs = await query<any>("SELECT * FROM product_variants WHERE product_id = :id ORDER BY color, size", { id });
  const is = await query<any>("SELECT * FROM product_images WHERE product_id = :id ORDER BY sort_order, id", { id });
  return {
    id: p.id, categoryId: p.category_id, name: p.name, description: p.description, status: p.status,
    wholesalePrice: p.wholesale_price, salePrice: p.sale_price,
    variants: vs.map(variantDto), images: is.map(imageDto),
  };
}

// ---------------------------------------------------------------- writes

async function create(r: any, adminId: number) {
  await checkCategory(r.categoryId);
  const name = r.name.trim();
  const productId = await insert(
    `INSERT INTO products (category_id, name, description, wholesale_price, sale_price, status)
     VALUES (:cat, :name, :desc, :w, :s, :status)`,
    { cat: r.categoryId, name, desc: blankToNull(r.description), w: r.wholesalePrice, s: r.salePrice, status: r.status ?? "ACTIVE" },
  );
  for (const v of r.variants ?? []) await addVariant(productId, v, adminId);
  for (const i of r.images ?? []) await addImage(productId, i);
  await audit(adminId, "PRODUCT_CREATED", "product", productId, { name, variants: r.variants?.length ?? 0 });
  return productDetail(productId);
}

/** Logs only what changed: name, prices and status (the description is not worth a log line). */
async function updateProduct(id: number, r: any, adminId: number) {
  const p = await findProduct(id);
  await checkCategory(r.categoryId);
  const name = r.name.trim();
  const status = r.status ?? "ACTIVE";
  await update(
    `UPDATE products SET category_id = :cat, name = :name, description = :desc, wholesale_price = :w,
            sale_price = :s, status = :status WHERE id = :id`,
    { cat: r.categoryId, name, desc: blankToNull(r.description), w: r.wholesalePrice, s: r.salePrice, status, id },
  );
  const changes: Record<string, unknown> = { name };
  if (p.name !== name) changes.oldName = p.name;
  if (Number(p.sale_price) !== Number(r.salePrice)) changes.salePrice = [p.sale_price, r.salePrice];
  if (Number(p.wholesale_price) !== Number(r.wholesalePrice)) changes.wholesalePrice = [p.wholesale_price, r.wholesalePrice];
  if (p.status !== status) changes.status = [p.status, status];
  await audit(adminId, "PRODUCT_UPDATED", "product", id, changes);
  return productDetail(id);
}

/** Soft delete: the product disappears from lists, old orders keep working. */
async function deleteProduct(id: number, adminId: number) {
  const p = await findProduct(id);
  await update("UPDATE products SET deleted_at = NOW(6) WHERE id = :id", { id });
  await audit(adminId, "PRODUCT_DELETED", "product", id, { name: p.name });
}

async function addVariant(productId: number, r: any, adminId: number) {
  await findProduct(productId);
  const qty = r.initialQty ?? 0;
  const id = await insert(
    `INSERT INTO product_variants (product_id, color, size, sku, stock_qty, low_stock_threshold)
     VALUES (:p, :color, :size, :sku, :qty, :low)`,
    {
      p: productId, color: clean(r.color), size: clean(r.size)!.toUpperCase(), sku: blankToNull(r.sku),
      qty, low: r.lowStockThreshold ?? 2,
    },
  );
  if (qty > 0) {
    const m = await insert(
      `INSERT INTO stock_movements (variant_id, delta, reason, order_id, created_by, note)
       VALUES (:v, :qty, 'RESTOCK', NULL, :by, 'المخزون الأول')`,
      { v: id, qty, by: adminId },
    );
    if (r.chargeCash !== false) await recordPurchase(id, m, qty, adminId);
  }
  return variantDto(await one("SELECT * FROM product_variants WHERE id = :id", { id }));
}

/** Changes the label fields only. Stock changes always go through adjust() (and are logged). */
async function updateVariant(id: number, r: any) {
  const n = await update(
    `UPDATE product_variants SET color = :color, size = :size, sku = :sku, low_stock_threshold = :low,
            version = version + 1 WHERE id = :id`,
    { color: clean(r.color), size: clean(r.size)!.toUpperCase(), sku: blankToNull(r.sku), low: r.lowStockThreshold, id },
  );
  if (!n) {
    const exists = await one("SELECT id FROM product_variants WHERE id = :id", { id });
    if (!exists) throw notFound("القطعة غير موجودة");
  }
  return variantDto(await one("SELECT * FROM product_variants WHERE id = :id", { id }));
}

async function addImage(productId: number, r: any) {
  await findProduct(productId);
  const url = r.url.trim();
  if (!url.startsWith("https://") && !url.startsWith("http://")) throw bad("رابط الصورة يجب أن يبدأ بـ https://");
  const id = await insert(
    "INSERT INTO product_images (product_id, kind, color, url, sort_order) VALUES (:p, :kind, :color, :url, :sort)",
    { p: productId, kind: r.kind, color: blankToNull(r.color), url, sort: r.sortOrder ?? 0 },
  );
  return imageDto(await one("SELECT * FROM product_images WHERE id = :id", { id }));
}

async function deleteImage(id: number) {
  const n = await update("DELETE FROM product_images WHERE id = :id", { id });
  if (!n) throw notFound("الصورة غير موجودة");
}

// ---------------------------------------------------------------- inventory

async function inventory(lowOnly: boolean, q: string | null) {
  const rows = await query<any>(
    `SELECT v.id AS variant_id, p.id AS product_id, p.name AS product_name, c.name AS category_name,
            v.color, v.size, v.sku, v.stock_qty, v.low_stock_threshold
     FROM product_variants v
     JOIN products p ON p.id = v.product_id AND p.deleted_at IS NULL
     JOIN categories c ON c.id = p.category_id
     WHERE (:lowOnly = FALSE OR v.stock_qty <= v.low_stock_threshold)
       AND (:q IS NULL OR LOWER(p.name) LIKE LOWER(:q))
     ORDER BY (v.stock_qty <= v.low_stock_threshold) DESC, p.name, v.color, v.size`,
    { lowOnly, q: likeContains(q) },
  );
  return rows.map((r) => ({
    variantId: r.variant_id, productId: r.product_id, productName: r.product_name, categoryName: r.category_name,
    color: r.color, size: r.size, sku: r.sku, stockQty: r.stock_qty, lowStockThreshold: r.low_stock_threshold,
  }));
}

/** The only way an admin changes stock by hand. Updates the quantity and writes the log row together. */
async function adjust(variantId: number, r: any, adminId: number) {
  if (r.reason !== "RESTOCK" && r.reason !== "MANUAL_ADJUST") throw bad("نوع الحركة غير مسموح هنا");
  if (r.delta === 0) throw bad("الكمية يجب ألا تكون صفراً");
  if (r.reason === "RESTOCK" && r.delta < 0) throw bad("إضافة المخزون يجب أن تكون بقيمة موجبة");
  if (r.reason === "MANUAL_ADJUST" && (r.note == null || r.note.trim() === "")) {
    throw bad("التصحيح اليدوي يحتاج ملاحظة توضح السبب");
  }
  const v = await one<any>("SELECT * FROM product_variants WHERE id = :id FOR UPDATE", { id: variantId });
  if (!v) throw notFound("القطعة غير موجودة");
  const newQty = v.stock_qty + r.delta;
  if (newQty < 0) throw bad("لا يمكن أن ينزل المخزون تحت الصفر");
  await update("UPDATE product_variants SET stock_qty = :q, version = version + 1 WHERE id = :id", { q: newQty, id: variantId });
  const m = await insert(
    `INSERT INTO stock_movements (variant_id, delta, reason, order_id, created_by, note)
     VALUES (:v, :d, :reason, NULL, :by, :note)`,
    { v: variantId, d: r.delta, reason: r.reason, by: adminId, note: blankToNull(r.note) },
  );
  if (r.reason === "RESTOCK" && r.chargeCash !== false) await recordPurchase(variantId, m, r.delta, adminId);
  return variantDto({ ...v, stock_qty: newQty });
}

async function movements(variantId: number) {
  const rows = await query<any>(
    "SELECT * FROM stock_movements WHERE variant_id = :v ORDER BY id DESC LIMIT 100",
    { v: variantId },
  );
  return rows.map((m) => ({
    id: m.id, delta: m.delta, reason: m.reason, createdBy: m.created_by, note: m.note, createdAt: m.created_at,
  }));
}

// ---------------------------------------------------------------- routes

api.get("/api/admin/categories", () => categories());
api.get("/api/admin/products", async (c) => list(c.q("q"), c.qInt("categoryId"), c.q("status")));
api.get("/api/admin/products/{id}", async (c) => productDetail(c.id()));
api.post("/api/admin/products", async (c) => create(parse(await c.body(), PRODUCT_CREATE), c.me.id));
api.put("/api/admin/products/{id}", async (c) => {
  const id = c.id();
  return updateProduct(id, parse(await c.body(), PRODUCT), c.me.id);
});
api.delete("/api/admin/products/{id}", async (c) => {
  await deleteProduct(c.id(), c.me.id);
  return { ok: true };
});
/** A colour/size added later from the product page (the ones sent with create are part of PRODUCT_CREATED). */
api.post("/api/admin/products/{id}/variants", async (c) => {
  const id = c.id();
  const v = await addVariant(id, parse(await c.body(), VARIANT), c.me.id);
  await audit(c.me.id, "VARIANT_ADDED", "product", id, { color: v.color, size: v.size, qty: v.stockQty });
  return v;
});
api.put("/api/admin/variants/{id}", async (c) => {
  const id = c.id();
  return updateVariant(id, parse(await c.body(), VARIANT_UPDATE));
});
api.post("/api/admin/products/{id}/images", async (c) => {
  const id = c.id();
  return addImage(id, parse(await c.body(), IMAGE));
});
api.delete("/api/admin/images/{id}", async (c) => {
  await deleteImage(c.id());
  return { ok: true };
});

api.get("/api/admin/inventory", async (c) => inventory(c.qBool("lowOnly", false)!, c.q("q")));
api.post("/api/admin/variants/{id}/stock", async (c) => {
  const id = c.id();
  return adjust(id, parse(await c.body(), STOCK_ADJUST), c.me.id);
});
api.get("/api/admin/variants/{id}/movements", async (c) => movements(c.id()));
/** Stock levels for the employee area: read only, no prices. */
api.get("/api/staff/inventory", async (c) => inventory(c.qBool("lowOnly", false)!, c.q("q")));
