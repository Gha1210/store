import { HttpError, UNREADABLE } from "./http";

/**
 * Request bodies: read like Jackson did (lenient scalar coercion, unknown fields ignored) and then checked
 * like Bean Validation, reporting the first broken rule with the same Arabic message as the Java backend.
 * Rules are checked in the order the fields are declared.
 */

export type Rule = {
  type: "string" | "int" | "decimal" | "bool" | "date" | "time" | "enum" | "list" | "object" | "any";
  notNull?: boolean;
  notBlank?: boolean;
  notEmpty?: boolean;
  size?: [number, number];
  min?: number;
  max?: number;
  decMin?: number;
  decMinExclusive?: boolean;
  decMax?: number;
  digits?: [number, number];
  pattern?: RegExp;
  email?: boolean;
  values?: readonly string[];
  of?: Schema | Rule;
  /** Java primitive (int, boolean): a missing value reads as 0 / false. */
  prim?: boolean;
};

export type Schema = Record<string, Rule>;

/** Field names the admin sees, in Arabic. Unknown fields fall back to the field's own name. */
const FIELDS: Record<string, string> = {
  phone: "رقم الهاتف", password: "كلمة السر",
  name: "اسم الموديل", description: "الوصف", categoryId: "التصنيف",
  wholesalePrice: "سعر الجملة", salePrice: "سعر البيع",
  color: "اللون", size: "المقاس", sku: "SKU",
  initialQty: "الكمية", lowStockThreshold: "حد التنبيه",
  delta: "الكمية", reason: "السبب", note: "الملاحظة",
  url: "رابط الصورة", kind: "نوع الصورة",
  customerName: "اسم الزبونة", governorate: "المحافظة", address: "العنوان",
  deliveryFee: "رسوم التوصيل", deliveryCost: "تكلفة المندوب",
  deliveryNotes: "ملاحظات التوصيل", paymentMethod: "طريقة الدفع",
  paymentStatus: "حالة الدفع", status: "الحالة", notes: "الملاحظات",
  items: "القطع", qty: "الكمية", variantId: "القطعة",
  proofUrl: "صورة التحويل",
  fullName: "الاسم", hiredAt: "تاريخ التعيين",
  currentPassword: "كلمة السر الحالية", newPassword: "كلمة السر الجديدة",
  shifts: "أيام الدوام", weekday: "اليوم", startTime: "بداية الدوام",
  endTime: "نهاية الدوام", fromDate: "بداية الإجازة", toDate: "نهاية الإجازة",
  approve: "القرار", platform: "المنصة", startDate: "تاريخ البداية",
  endDate: "تاريخ النهاية", cost: "التكلفة", messagesCount: "عدد الرسائل",
  commentsCount: "عدد التعليقات", body: "نص الملاحظة", audience: "لمن تظهر",
  showUntil: "تاريخ الإخفاء", cliqAlias: "اسم كليك",
  storeWhatsapp: "واتساب المتجر", myPassword: "كلمة السر الخاصة بك",
};

class Unreadable extends Error {}

function unreadable(): never {
  throw new Unreadable();
}

const isRule = (x: Schema | Rule): x is Rule => typeof (x as Rule).type === "string";

// ------------------------------------------------------------------ reading (Jackson)

function readScalar(v: unknown, r: Rule): unknown {
  if (v === null || v === undefined) {
    if (r.prim) return r.type === "bool" ? false : 0;
    return null;
  }
  switch (r.type) {
    case "any":
      return v;
    case "string":
      if (typeof v === "string") return v;
      if (typeof v === "number" || typeof v === "boolean") return String(v);
      return unreadable();
    case "int": {
      let n: number;
      if (typeof v === "number") n = v;
      else if (typeof v === "string") {
        if (v.trim() === "") return r.prim ? 0 : null;
        if (!/^\s*[-+]?\d+(\.\d+)?\s*$/.test(v)) return unreadable();
        n = Number(v);
      } else return unreadable();
      if (!Number.isFinite(n)) return unreadable();
      n = Math.trunc(n);
      if (!Number.isSafeInteger(n)) return unreadable();
      return n;
    }
    case "decimal": {
      if (typeof v === "number") return Number.isFinite(v) ? v : unreadable();
      if (typeof v === "string") {
        if (v.trim() === "") return null;
        if (!/^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(v)) return unreadable();
        return new Dec(v.trim());
      }
      return unreadable();
    }
    case "bool":
      if (typeof v === "boolean") return v;
      if (v === "true") return true;
      if (v === "false") return false;
      if (typeof v === "number") return v !== 0;
      if (v === "") return r.prim ? false : null;
      return unreadable();
    case "date":
      if (typeof v !== "string") return unreadable();
      if (v === "") return null;
      if (!validDate(v)) return unreadable();
      return v;
    case "time": {
      if (typeof v !== "string") return unreadable();
      if (v === "") return null;
      const m = v.match(/^(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?$/);
      if (!m || +m[1] > 23 || +m[2] > 59 || +(m[3] ?? 0) > 59) return unreadable();
      return `${m[1]}:${m[2]}:${m[3] ?? "00"}`;
    }
    case "enum":
      if (typeof v !== "string" || !r.values!.includes(v)) return unreadable();
      return v;
    case "list": {
      if (!Array.isArray(v)) return unreadable();
      const of = r.of!;
      return v.map((x) => (isRule(of) ? readScalar(x, of) : readObject(x, of)));
    }
    case "object":
      return readObject(v, r.of as Schema);
  }
}

function readObject(v: unknown, s: Schema): Record<string, unknown> | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "object" || Array.isArray(v)) return unreadable();
  const src = v as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, r] of Object.entries(s)) out[k] = readScalar(src[k], r);
  return out;
}

export function validDate(v: string): boolean {
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/** A decimal typed as text keeps its digits (for @Digits); everywhere else it acts as a number. */
export class Dec {
  constructor(public text: string) {}
  valueOf() { return Number(this.text); }
  toJSON() { return Number(this.text); }
  toString() { return this.text; }
}

// ------------------------------------------------------------------ checking (Bean Validation)

type Violation = { field: string; code: string; min?: number };

function digitsOf(v: unknown): [number, number] {
  let t = v instanceof Dec ? v.text : String(v);
  t = t.replace(/^[-+]/, "");
  if (/e/i.test(t)) t = Number(t).toFixed(20).replace(/0+$/, "");
  const [i, f = ""] = t.split(".");
  const intDigits = i.replace(/^0+/, "").length;
  return [intDigits, f.length];
}

function check(field: string, v: unknown, r: Rule): Violation | null {
  if (r.notNull && v == null) return { field, code: "NotNull" };
  if (r.notBlank && (v == null || String(v).trim() === "")) return { field, code: "NotBlank" };
  if (r.notEmpty && (v == null || (Array.isArray(v) ? v.length === 0 : String(v).length === 0))) {
    return { field, code: "NotEmpty" };
  }
  if (v == null) return null;
  if (r.size) {
    const len = Array.isArray(v) ? v.length : String(v).length;
    if (len < r.size[0] || len > r.size[1]) return { field, code: "Size", min: len < r.size[0] ? r.size[0] : undefined };
  }
  const n = typeof v === "number" ? v : v instanceof Dec ? Number(v.text) : NaN;
  if (r.min != null && n < r.min) return { field, code: "Min" };
  if (r.max != null && n > r.max) return { field, code: "Max" };
  if (r.decMin != null && (r.decMinExclusive ? n <= r.decMin : n < r.decMin)) return { field, code: "DecimalMin" };
  if (r.decMax != null && n > r.decMax) return { field, code: "DecimalMax" };
  if (r.digits) {
    const [i, f] = digitsOf(v);
    if (i > r.digits[0] || f > r.digits[1]) return { field, code: "Digits" };
  }
  if (r.pattern && !r.pattern.test(String(v))) return { field, code: "Pattern" };
  if (r.email && String(v) !== "" && !/^[^@\s]+@[^@\s]+$/.test(String(v))) return { field, code: "Email" };
  if (r.type === "list" && r.of) {
    const of = r.of;
    for (const x of v as unknown[]) {
      if (x == null && !isRule(of)) return { field, code: "NotNull" };
      const bad = isRule(of) ? check(field, x, of) : checkObject(x as Record<string, unknown>, of);
      if (bad) return bad;
    }
  }
  if (r.type === "object" && r.of) return checkObject(v as Record<string, unknown>, r.of as Schema);
  return null;
}

function checkObject(o: Record<string, unknown> | null, s: Schema): Violation | null {
  if (!o) return null;
  for (const [k, r] of Object.entries(s)) {
    const bad = check(k, o[k], r);
    if (bad) return bad;
  }
  return null;
}

function message(v: Violation): string {
  const label = "«" + (FIELDS[v.field] ?? v.field) + "»";
  switch (v.code) {
    case "NotNull":
    case "NotBlank":
    case "NotEmpty":
      return label + " مطلوب";
    case "Min":
    case "DecimalMin":
      return label + " أقل من المسموح";
    case "Max":
    case "DecimalMax":
      return label + " أكبر من المسموح";
    case "Size":
      return v.min != null
        ? label + " أقصر من المسموح" + (v.min > 1 ? ` (${v.min} على الأقل)` : "")
        : label + " أطول من المسموح";
    case "Digits":
      return label + " رقم غير صالح (خانتان عشريتان على الأكثر)";
    default:
      return label + " غير صالح";
  }
}

/** Reads and checks a JSON body. Throws the API's 400 errors. */
export function parse<T = any>(raw: unknown, schema: Schema): T {
  let o: Record<string, unknown> | null;
  try {
    if (raw === undefined || raw === null) unreadable();
    o = readObject(raw, schema);
  } catch (e) {
    if (e instanceof Unreadable) throw new HttpError(400, UNREADABLE);
    throw e;
  }
  const v = checkObject(o, schema);
  if (v) throw new HttpError(400, message(v));
  return unwrap(o) as T;
}

function unwrap(v: unknown): unknown {
  if (v instanceof Dec) return Number(v.text);
  if (Array.isArray(v)) return v.map(unwrap);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = unwrap(x);
    return out;
  }
  return v;
}

// shorthands for schemas
export const S = {
  str: (extra: Partial<Rule> = {}): Rule => ({ type: "string", ...extra }),
  int: (extra: Partial<Rule> = {}): Rule => ({ type: "int", ...extra }),
  dec: (extra: Partial<Rule> = {}): Rule => ({ type: "decimal", ...extra }),
  bool: (extra: Partial<Rule> = {}): Rule => ({ type: "bool", ...extra }),
  date: (extra: Partial<Rule> = {}): Rule => ({ type: "date", ...extra }),
  time: (extra: Partial<Rule> = {}): Rule => ({ type: "time", ...extra }),
  enumOf: (values: readonly string[], extra: Partial<Rule> = {}): Rule => ({ type: "enum", values, ...extra }),
  list: (of: Schema | Rule, extra: Partial<Rule> = {}): Rule => ({ type: "list", of, ...extra }),
  obj: (of: Schema, extra: Partial<Rule> = {}): Rule => ({ type: "object", of, ...extra }),
  any: (extra: Partial<Rule> = {}): Rule => ({ type: "any", ...extra }),
};

/** BigDecimal-style money: always two decimals as a plain number for SQL. */
export function num(v: unknown): number | null {
  if (v == null) return null;
  return Number(v instanceof Dec ? v.text : v);
}
