import { api } from "../router";
import { hashPassword, throttle } from "../auth";
import { insert, one, query, update, value, column } from "../db";
import { bad, notFound } from "../http";
import { parse, S } from "../validate";
import { audit, blankToNull, bool, likeContains, normalizePhone, todayAmman } from "../util";

// =====================================================================
// customers: one row per phone number (everyone who ordered, plus every website account)
// =====================================================================

const FILTERS = ["account", "open", "returns", "blocked"];

/** Orders grouped by phone, joined with customer accounts by phone. */
const CUSTOMERS = `
  WITH o AS (
      SELECT phone,
             SUBSTRING_INDEX(GROUP_CONCAT(customer_name ORDER BY created_at DESC SEPARATOR '\u001f'), '\u001f', 1)
                 AS last_name,
             COUNT(*) AS orders,
             COUNT(CASE WHEN status IN ('PENDING_PAYMENT', 'PREPARING', 'SHIPPED') THEN 1 END) AS open,
             COUNT(CASE WHEN status = 'DELIVERED' THEN 1 END) AS delivered,
             COUNT(CASE WHEN status IN ('RETURNED', 'REFUSED') THEN 1 END) AS returned,
             COUNT(CASE WHEN status = 'CANCELLED' THEN 1 END) AS cancelled,
             COALESCE(SUM(CASE WHEN status = 'DELIVERED' THEN grand_total END), 0) AS spent,
             MAX(created_at) AS last_order_at
      FROM orders WHERE deleted_at IS NULL GROUP BY phone
  ), a AS (
      SELECT id, phone, full_name, status, created_at FROM users
      WHERE role = 'CUSTOMER' AND deleted_at IS NULL
  ), c AS (
      SELECT COALESCE(a.phone, o.phone) AS phone, COALESCE(a.full_name, o.last_name) AS name,
             o.last_name, a.id AS account_id, a.status AS account_status, a.created_at AS joined_at,
             COALESCE(o.orders, 0) AS orders, COALESCE(o.open, 0) AS open,
             COALESCE(o.delivered, 0) AS delivered, COALESCE(o.returned, 0) AS returned,
             COALESCE(o.cancelled, 0) AS cancelled, COALESCE(o.spent, 0) AS spent, o.last_order_at,
             EXISTS (SELECT 1 FROM blocked_phones b WHERE b.phone = COALESCE(a.phone, o.phone)) AS blocked
      FROM o LEFT JOIN a ON a.phone = o.phone
      UNION ALL
      SELECT a.phone, a.full_name, NULL, a.id, a.status, a.created_at, 0, 0, 0, 0, 0, 0, NULL,
             EXISTS (SELECT 1 FROM blocked_phones b WHERE b.phone = a.phone)
      FROM a WHERE NOT EXISTS (SELECT 1 FROM o WHERE o.phone = a.phone)
  )
`;

const CUSTOMER_WHERE = `
  WHERE (:q IS NULL OR c.name LIKE :q OR c.last_name LIKE :q
         OR c.phone LIKE :qPhone)
    AND (:filter IS NULL
         OR (:filter = 'account' AND c.account_id IS NOT NULL)
         OR (:filter = 'open' AND c.open > 0)
         OR (:filter = 'returns' AND c.returned > 0)
         OR (:filter = 'blocked' AND c.blocked))
`;

api.get("/api/admin/customers", async (c) => {
  const filter = c.q("filter");
  const page = c.qInt("page", 0)!, size = c.qInt("size", 25)!;
  const f = filter == null || filter.trim() === "" ? null : filter.trim();
  if (f != null && !FILTERS.includes(f)) throw bad("فلتر غير معروف");
  const s = Math.min(Math.max(size, 1), 100);
  const p = Math.max(page, 0);
  const qTrim = (c.q("q") ?? "").trim();
  const params = { q: likeContains(qTrim), qPhone: likeContains(normalizePhone(qTrim)), filter: f, limit: s, offset: p * s };
  const total = Number(await value(`${CUSTOMERS} SELECT COUNT(*) FROM c ${CUSTOMER_WHERE}`, params));
  const rows = await query<any>(
    `${CUSTOMERS} SELECT * FROM c ${CUSTOMER_WHERE}
     ORDER BY GREATEST(COALESCE(c.last_order_at, c.joined_at), COALESCE(c.joined_at, c.last_order_at)) DESC, c.phone
     LIMIT :limit OFFSET :offset`, params,
  );
  return {
    items: rows.map((r) => ({
      phone: r.phone, name: r.name, accountId: r.account_id ?? null, accountStatus: r.account_status ?? null,
      joinedAt: r.joined_at ?? null, orders: Number(r.orders), open: Number(r.open), delivered: Number(r.delivered),
      returned: Number(r.returned), cancelled: Number(r.cancelled), spent: Number(r.spent),
      lastOrderAt: r.last_order_at ?? null, blocked: bool(r.blocked),
    })),
    total, page: p, size: s,
  };
});

/** For a customer who forgot her password and asked on WhatsApp. The admin tells her the new one. */
api.post("/api/admin/customers/{id}/password", async (c) => {
  const id = c.id();
  const r = parse<any>(await c.body(), { password: S.str({ notBlank: true, size: [8, 72] }) });
  const phone = await column<string>(
    "SELECT phone FROM users WHERE id = :id AND role = 'CUSTOMER' AND deleted_at IS NULL", { id },
  );
  if (!phone.length) throw notFound("حساب الزبونة غير موجود");
  await update("UPDATE users SET password_hash = :h WHERE id = :id", { h: await hashPassword(r.password), id });
  throttle.reset(phone[0]);
  await audit(c.me.id, "CUSTOMER_PASSWORD_RESET", "user", id, { phone: phone[0] });
  return { ok: true };
});

// =====================================================================
// blocked phones: may not order on the website; a customer account with the phone is blocked too
// =====================================================================

async function blockedList() {
  return (await query<any>(
    `SELECT b.phone, b.reason, b.created_at, u.full_name AS blocked_by_name,
            (SELECT o.customer_name FROM orders o WHERE o.phone = b.phone ORDER BY o.created_at DESC LIMIT 1)
                AS last_name,
            (SELECT COUNT(*) FROM orders o WHERE o.phone = b.phone AND o.source = 'WEBSITE') AS website_orders
     FROM blocked_phones b LEFT JOIN users u ON u.id = b.blocked_by
     ORDER BY b.created_at DESC`,
  )).map((r) => ({
    phone: r.phone, reason: r.reason, blockedByName: r.blocked_by_name, createdAt: r.created_at,
    lastCustomerName: r.last_name, websiteOrders: Number(r.website_orders),
  }));
}

api.get("/api/admin/blocked-phones", () => blockedList());

api.post("/api/admin/blocked-phones", async (c) => {
  const r = parse<any>(await c.body(), {
    phone: S.str({ notBlank: true, size: [0, 20] }),
    reason: S.str({ size: [0, 500] }),
  });
  const phone = normalizePhone(r.phone);
  if (!/^07\d{8}$/.test(phone)) throw bad("رقم الهاتف يجب أن يكون بصيغة 07XXXXXXXX");
  const staff = Number(await value(
    "SELECT COUNT(*) FROM users WHERE phone = :p AND role IN ('ADMIN', 'EMPLOYEE') AND deleted_at IS NULL", { p: phone },
  ));
  if (staff > 0) throw bad("هذا رقم موظف. أوقف حسابه من صفحة الموظفين.");
  const reason = blankToNull(r.reason);
  await update(
    `INSERT INTO blocked_phones (phone, reason, blocked_by) VALUES (:p, :r, :u)
     ON DUPLICATE KEY UPDATE reason = VALUES(reason)`, { p: phone, r: reason, u: c.me.id },
  );
  await update("UPDATE users SET status = 'BLOCKED' WHERE phone = :p AND role = 'CUSTOMER' AND status = 'ACTIVE'", { p: phone });
  await audit(c.me.id, "PHONE_BLOCKED", "blocked_phones", null, reason == null ? { phone } : { phone, reason });
  return blockedList();
});

api.delete("/api/admin/blocked-phones/{phone}", async (c) => {
  const p = normalizePhone(c.path("phone"));
  const n = await update("DELETE FROM blocked_phones WHERE phone = :p", { p });
  if (!n) throw notFound("هذا الرقم غير محظور");
  await update("UPDATE users SET status = 'ACTIVE' WHERE phone = :p AND role = 'CUSTOMER' AND status = 'BLOCKED'", { p });
  await audit(c.me.id, "PHONE_UNBLOCKED", "blocked_phones", null, { phone: p });
  return blockedList();
});

// =====================================================================
// public notes for the staff, the customers, or both; can stop showing after a chosen Amman day
// =====================================================================

const NOTE_SELECT = `
  SELECT a.id, a.body, a.audience, a.created_at, u.full_name AS author,
         DATE(CONVERT_TZ(a.expires_at, '+00:00', '+03:00')) - INTERVAL 1 DAY AS show_until,
         (a.expires_at IS NULL OR a.expires_at > now()) AS active
  FROM announcements a JOIN users u ON u.id = a.author_id`;

const noteRow = (r: any) => ({
  id: r.id, body: r.body, audience: r.audience, showUntil: r.show_until == null ? null : String(r.show_until).slice(0, 10),
  active: bool(r.active), authorName: r.author, createdAt: r.created_at,
});

async function note(id: number) {
  const r = await one<any>(`${NOTE_SELECT} WHERE a.id = :id`, { id });
  if (!r) throw notFound("الملاحظة غير موجودة");
  return noteRow(r);
}

const NOTE_REQUEST = {
  body: S.str({ notBlank: true, size: [0, 2000] }),
  audience: S.str({ pattern: /^(ALL|STAFF|CUSTOMERS)$/ }),
  showUntil: S.date(),
};

function noteParams(r: any) {
  if (r.showUntil != null && r.showUntil < todayAmman()) throw bad("تاريخ الإخفاء مضى، اختر اليوم أو بعده");
  return { b: r.body.trim(), a: r.audience ?? "ALL", until: r.showUntil ?? null };
}

api.get("/api/admin/notes", async () =>
  (await query<any>(`${NOTE_SELECT} ORDER BY active DESC, a.created_at DESC LIMIT 200`)).map(noteRow));

api.post("/api/admin/notes", async (c) => {
  const p = noteParams(parse(await c.body(), NOTE_REQUEST));
  const id = await insert(
    `INSERT INTO announcements (author_id, body, audience, expires_at)
     VALUES (:u, :b, :a, CONVERT_TZ(CAST(:until AS DATETIME) + INTERVAL 1 DAY, '+03:00', '+00:00'))`,
    { ...p, u: c.me.id },
  );
  await audit(c.me.id, "NOTE_CREATED", "announcement", id, null);
  return note(id);
});

api.put("/api/admin/notes/{id}", async (c) => {
  const id = c.id();
  const r = parse(await c.body(), NOTE_REQUEST);
  await note(id);
  const p = noteParams(r);
  await update(
    `UPDATE announcements SET body = :b, audience = :a,
            expires_at = CONVERT_TZ(CAST(:until AS DATETIME) + INTERVAL 1 DAY, '+03:00', '+00:00')
     WHERE id = :id`, { ...p, id },
  );
  await audit(c.me.id, "NOTE_UPDATED", "announcement", id, null);
  return note(id);
});

api.post("/api/admin/notes/{id}/delete", async (c) => {
  const id = c.id();
  const n = await note(id);
  await update("DELETE FROM announcements WHERE id = :id", { id });
  await audit(c.me.id, "NOTE_DELETED", "announcement", id, { body: n.body });
  return { deleted: true };
});

// =====================================================================
// store settings (app_settings); a new delivery fee only affects orders created afterwards
// =====================================================================

async function getSettings() {
  const s: Record<string, string> = {};
  for (const r of await query<any>("SELECT `key`, value FROM app_settings")) s[r.key] = r.value;
  const feeText = (s.delivery_fee ?? "0").trim();
  const m = feeText.match(/^[-+]?\d*(?:\.(\d*))?$/);
  const fee = m && feeText !== "" && feeText !== "." && (m[1] ?? "").replace(/0+$/, "").length <= 2 ? Number(feeText) : 0;
  const openText = (s.max_open_orders ?? "0").trim();
  const maxOpen = /^[-+]?\d+$/.test(openText) && Math.abs(Number(openText)) <= 2147483647 ? Math.max(0, Number(openText)) : 0;
  return { deliveryFee: fee, cliqAlias: s.cliq_alias ?? "", storeWhatsapp: s.store_whatsapp ?? "", maxOpenOrders: maxOpen };
}

async function putSetting(key: string, v: string) {
  await update("INSERT INTO app_settings (`key`, value) VALUES (:k, :v) ON DUPLICATE KEY UPDATE value = VALUES(value)", { k: key, v });
}

api.get("/api/admin/settings", () => getSettings());

api.put("/api/admin/settings", async (c) => {
  const r = parse<any>(await c.body(), {
    deliveryFee: S.dec({ notNull: true, decMin: 0, decMax: 999.99, digits: [3, 2] }),
    cliqAlias: S.str({ size: [0, 60] }),
    storeWhatsapp: S.str({ size: [0, 20] }),
    /** website orders one phone may have open at once; 0 = no limit, null = unchanged */
    maxOpenOrders: S.int({ min: 0, max: 50 }),
  });
  const whatsapp = r.storeWhatsapp == null || r.storeWhatsapp.trim() === "" ? "" : normalizePhone(r.storeWhatsapp);
  if (whatsapp !== "" && !/^07\d{8}$/.test(whatsapp)) throw bad("رقم واتساب المتجر يجب أن يكون بصيغة 07XXXXXXXX");
  const before = await getSettings();
  await putSetting("delivery_fee", Number(r.deliveryFee).toFixed(2));
  await putSetting("cliq_alias", r.cliqAlias == null ? "" : r.cliqAlias.trim());
  await putSetting("store_whatsapp", whatsapp);
  if (r.maxOpenOrders != null) await putSetting("max_open_orders", String(r.maxOpenOrders));
  const after = await getSettings();
  await audit(c.me.id, "SETTINGS_UPDATED", "app_settings", null, { before, after });
  return after;
});
