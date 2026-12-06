// Dates and phone links used by the order screens. Times are shown in the store's own zone.
const TZ = "Asia/Amman";

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("ar-JO", { timeZone: TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const dateOnly = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("ar-JO", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" });

/** 07XXXXXXXX -> https://wa.me/9627XXXXXXXX, with an optional prefilled message. */
export function whatsapp(phone: string, text?: string) {
  const intl = phone.startsWith("0") ? `962${phone.slice(1)}` : phone;
  return `https://wa.me/${intl}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export const money = (n: number) => n.toFixed(2);

/**
 * Reads a number the way staff type it: Arabic digits (١٢٫٥) or Latin (12.5), with "٫" or "," as the decimal point.
 * Returns null for an empty field and NaN for anything that isn't a number.
 */
export function toNum(text: string | number | null | undefined): number | null {
  if (text === null || text === undefined) return null;
  const s = String(text).trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, ".");
  if (s === "") return null;
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

/** A price check shared by the product forms: required, not negative, at most 2 decimals. Returns an error or null. */
export function priceError(label: string, text: string): string | null {
  const n = toNum(text);
  if (n === null) return `أدخل ${label}`;
  if (Number.isNaN(n) || n < 0) return `${label} يجب أن يكون رقماً موجباً`;
  if (Math.round(n * 100) !== n * 100 && Math.abs(Math.round(n * 100) - n * 100) > 1e-6) return `${label}: خانتان عشريتان على الأكثر`;
  return null;
}

/** "10:00:00" -> "10:00" (24-hour, the form the API and the time pickers use). */
export const hhmm = (t: string) => t.slice(0, 5);

/** 24-hour "HH:mm" as hour 1–12, minutes and ص (AM) / م (PM). */
export function to12(t: string): { hour: number; minute: string; pm: boolean } {
  const [h, m] = hhmm(t).split(":").map(Number);
  return { hour: h % 12 === 0 ? 12 : h % 12, minute: String(m).padStart(2, "0"), pm: h >= 12 };
}

/** Hour 1–12, minutes and AM/PM back to 24-hour "HH:mm". */
export function from12(hour: number, minute: string, pm: boolean): string {
  const h = (hour % 12) + (pm ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${minute}`;
}

/** "18:30:00" -> "6:30 م", "09:00" -> "9:00 ص", "12:00" -> "12:00 م", "00:00" -> "12:00 ص". */
export function clock12(t: string): string {
  const { hour, minute, pm } = to12(t);
  return `${hour}:${minute} ${pm ? "م" : "ص"}`;
}

/** A shift as "10:00 ص – 6:00 م" (reads start first in RTL text). */
export const shiftRange = (start: string, end: string) => `${clock12(start)} – ${clock12(end)}`;

/** A short day like "٥ آذار" for leave ranges and campaign dates (Amman calendar). */
export const shortDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("ar-JO", { timeZone: "Asia/Amman", day: "numeric", month: "short" });

/** "from – to", or just one day when they match. */
export const dayRange = (from: string, to: string) => (from === to ? shortDate(from) : `${shortDate(from)} – ${shortDate(to)}`);

/** Enough digits typed (Arabic or Latin) to be worth asking the backend about; it does the real check. */
export function phoneDigits(raw: string): number {
  return raw.replace(/[٠-٩]/g, "0").replace(/[۰-۹]/g, "0").replace(/\D/g, "").length;
}
