// Turns one activity-log entry from /api/admin/activity into an Arabic sentence for the admin.
import { cashKindLabels, paymentLabels, statusLabels, type OrderStatus, type PaymentStatus } from "@/lib/types";

export type ActivityGroup = "orders" | "stock" | "money" | "team" | "customers" | "settings";

export type ActivityEntry = {
  key: string; at: string; actorId: number | null; actorName: string | null; actorRole: string | null;
  action: string; group: ActivityGroup; entity: string; entityId: number | null; label: string | null;
  details: Record<string, unknown> | null;
};
export type ActivityPage = { items: ActivityEntry[]; total: number; page: number; size: number };
export type ActivityActor = { id: number; name: string; role: string; deleted: boolean };

export const groupLabels: Record<ActivityGroup, string> = {
  orders: "الطلبات", stock: "الموديلات والمخزون", money: "المال والإعلانات",
  team: "الفريق", customers: "الزبائن", settings: "الإعدادات والملاحظات",
};

const settingLabels: Record<string, string> = {
  deliveryFee: "رسوم التوصيل", cliqAlias: "اسم كليك", storeWhatsapp: "واتساب المتجر", maxOpenOrders: "حد الطلبات المفتوحة",
};
const productStatus: Record<string, string> = { ACTIVE: "معروض", HIDDEN: "مخفي" };

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const num = (v: unknown) => Number(v);
const jd = (v: unknown) => `${num(v).toFixed(2)} د.أ`;
const st = (v: unknown) => statusLabels[str(v) as OrderStatus] ?? str(v);
const pay = (v: unknown) => paymentLabels[str(v) as PaymentStatus] ?? str(v);
const pair = (v: unknown): [unknown, unknown] => (Array.isArray(v) ? [v[0], v[1]] : [undefined, undefined]);

/** Who did it: a team member's name, or the website for things nobody on the team did. */
export function actorText(e: ActivityEntry): string {
  if (e.actorName) return e.actorName;
  return e.group === "orders" ? "زبونة من الموقع" : "النظام";
}

/** A link to the thing the entry is about, when there is a page for it. */
export function entityHref(e: ActivityEntry): string | null {
  if (e.entityId === null) return null;
  if (e.entity === "order" && e.action !== "ORDER_DELETED") return `/admin/orders/${e.entityId}`;
  if (e.entity === "product" && e.action !== "PRODUCT_DELETED") return `/admin/products/${e.entityId}`;
  if (e.entity === "user" && e.action.startsWith("EMPLOYEE_") && e.action !== "EMPLOYEE_DELETED") return `/admin/employees/${e.entityId}`;
  return null;
}

/** Main sentence plus an optional second line with the details. */
export function describe(e: ActivityEntry): { title: string; detail?: string } {
  const d = e.details ?? {};
  const what = e.label ?? "";
  switch (e.action) {
    case "ORDER_CREATED": return { title: `أنشأ الطلب ${what}` };
    case "ORDER_STATUS": return { title: `غيّر حالة الطلب ${what}`, detail: `${st(d.from)} ← ${st(d.to)}${d.note ? ` · ${str(d.note)}` : ""}` };
    case "ORDER_EDITED": return { title: `عدّل قطع الطلب ${what || str(d.orderNo)}` };
    case "ORDER_PAYMENT": return { title: `غيّر دفع الطلب ${what || str(d.orderNo)}`, detail: `${pay(d.from)} ← ${pay(d.to)}` };
    case "ORDER_DELETED": return { title: `حذف الطلب ${str(d.orderNo) || what}`, detail: d.reason ? str(d.reason) : undefined };
    case "DELETE_REQUESTED": return { title: `طلب حذف الطلب ${what}`, detail: d.reason ? str(d.reason) : undefined };
    case "APPROVAL_APPROVED": return { title: "وافق على طلب حذف" };
    case "APPROVAL_REJECTED": return { title: "رفض طلب حذف" };

    case "PRODUCT_CREATED": return { title: `أضاف الموديل ${str(d.name) || what}`, detail: num(d.variants) ? `${num(d.variants)} لون/مقاس` : undefined };
    case "PRODUCT_UPDATED": {
      const parts: string[] = [];
      if (d.oldName) parts.push(`الاسم كان «${str(d.oldName)}»`);
      if (d.salePrice) { const [a, b] = pair(d.salePrice); parts.push(`سعر البيع ${jd(a)} ← ${jd(b)}`); }
      if (d.wholesalePrice) { const [a, b] = pair(d.wholesalePrice); parts.push(`سعر الجملة ${jd(a)} ← ${jd(b)}`); }
      if (d.status) { const [a, b] = pair(d.status); parts.push(`${productStatus[str(a)] ?? str(a)} ← ${productStatus[str(b)] ?? str(b)}`); }
      return { title: `عدّل الموديل ${str(d.name) || what}`, detail: parts.length ? parts.join(" · ") : "الوصف أو التصنيف" };
    }
    case "PRODUCT_DELETED": return { title: `حذف الموديل ${str(d.name) || what}` };
    case "VARIANT_ADDED": return { title: `أضاف ${str(d.color)} / ${str(d.size)} إلى ${what}`, detail: `الكمية ${num(d.qty)}` };
    case "STOCK_RESTOCK": return { title: `أدخل بضاعة: ${what}`, detail: `${str(d.color)} / ${str(d.size)} · +${num(d.delta)}${d.note ? ` · ${str(d.note)}` : ""}` };
    case "STOCK_ADJUST": {
      const n = num(d.delta);
      return { title: `عدّل مخزون ${what}`, detail: `${str(d.color)} / ${str(d.size)} · ${n > 0 ? "+" : ""}${n}${d.note ? ` · ${str(d.note)}` : ""}` };
    }

    case "CASH_ENTRY_CREATED": return { title: `سجّل حركة صندوق: ${cashKindLabels[str(d.kind) as keyof typeof cashKindLabels] ?? str(d.kind)}`, detail: jd(d.amount) };
    case "CASH_ENTRY_UPDATED": return { title: `عدّل حركة صندوق: ${cashKindLabels[str(d.kind) as keyof typeof cashKindLabels] ?? str(d.kind)}`, detail: `${jd(d.from)} ← ${jd(d.to)}` };
    case "CASH_ENTRY_DELETED": return { title: `حذف حركة صندوق: ${cashKindLabels[str(d.kind) as keyof typeof cashKindLabels] ?? str(d.kind)}`, detail: jd(d.amount) };
    case "SALARY_PAID": return { title: "دفع راتب", detail: `${str(d.month)} · ${jd(d.amount)}` };
    case "CAMPAIGN_CREATED": return { title: `أضاف الحملة ${str(d.name) || what}` };
    case "CAMPAIGN_UPDATED": return { title: `عدّل الحملة ${str(d.name) || what}` };
    case "CAMPAIGN_DELETED": return { title: `حذف الحملة ${str(d.name) || what}`, detail: d.spent !== undefined ? `صُرف ${jd(d.spent)}` : undefined };

    case "EMPLOYEE_CREATED": return { title: `أضاف الموظف ${str(d.name) || what}` };
    case "EMPLOYEE_UPDATED": return { title: `عدّل بيانات ${what || str(d.name)}`, detail: d.salary !== undefined ? `الراتب ${jd(d.salary)}` : undefined };
    case "EMPLOYEE_BLOCKED": return { title: `أوقف حساب ${what}` };
    case "EMPLOYEE_UNBLOCKED": return { title: `أعاد تفعيل حساب ${what}` };
    case "EMPLOYEE_PASSWORD_RESET": return { title: `غيّر كلمة سر ${what}` };
    case "EMPLOYEE_DELETED": return { title: `حذف الموظف ${str(d.name) || what}` };
    case "EMPLOYEE_SCHEDULE": return { title: `غيّر دوام ${what}`, detail: `${num(d.days)} أيام بالأسبوع` };
    case "LEAVE_ADDED": return { title: "سجّل إجازة", detail: `${str(d.from)} – ${str(d.to)}` };
    case "LEAVE_APPROVED": return { title: "وافق على إجازة" };
    case "LEAVE_REJECTED": return { title: "رفض إجازة" };
    case "LEAVE_DELETED": return { title: "حذف إجازة" };
    case "LEAVE_WITHDRAWN": return { title: "سحب طلب إجازة" };
    case "ADMIN_CREATED": return { title: `أضاف المدير ${str(d.name) || what}` };
    case "ADMIN_PASSWORD_RESET": return { title: `غيّر كلمة سر المدير ${what}` };
    case "ADMIN_PASSWORD_RESET_ENV": return { title: "استعاد كلمة سر المدير من إعدادات السيرفر (ADMIN_RESET)" };
    case "ADMIN_DELETED": return { title: `حذف المدير ${str(d.name) || what}` };

    case "PHONE_BLOCKED": return { title: `حظر الرقم ${str(d.phone)}`, detail: d.reason ? str(d.reason) : undefined };
    case "PHONE_UNBLOCKED": return { title: `ألغى حظر الرقم ${str(d.phone)}` };
    case "CUSTOMER_PASSWORD_RESET": return { title: `غيّر كلمة سر الزبونة ${str(d.phone)}` };

    case "SETTINGS_UPDATED": {
      const before = (d.before ?? {}) as Record<string, unknown>;
      const after = (d.after ?? {}) as Record<string, unknown>;
      const parts = Object.keys(settingLabels)
        .filter((k) => str(before[k]) !== str(after[k]))
        .map((k) => `${settingLabels[k]}: ${str(before[k]) || "—"} ← ${str(after[k]) || "—"}`);
      return { title: "غيّر إعدادات المتجر", detail: parts.length ? parts.join(" · ") : "بدون تغيير" };
    }
    case "NOTE_CREATED": return { title: "أضاف ملاحظة عامة" };
    case "NOTE_UPDATED": return { title: "عدّل ملاحظة عامة" };
    case "NOTE_DELETED": return { title: "حذف ملاحظة عامة", detail: d.body ? str(d.body).slice(0, 80) : undefined };
    default: return { title: e.action };
  }
}
