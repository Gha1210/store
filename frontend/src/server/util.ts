import { insert, update } from "./db";

/** Stores every phone number in one format: 07XXXXXXXX. */
export function normalizePhone(raw: string | null | undefined): string {
  if (raw == null) return "";
  let s = "";
  for (const ch of raw) {
    const c = ch.charCodeAt(0);
    // Arabic phone keyboards type ٠١٢٣ (U+0660..) or ۰۱۲۳ (U+06F0..): turn them into 0123.
    if (c >= 0x660 && c <= 0x669) s += String.fromCharCode(48 + c - 0x660);
    else if (c >= 0x6f0 && c <= 0x6f9) s += String.fromCharCode(48 + c - 0x6f0);
    else s += ch;
  }
  // spaces (incl. no-break), dashes, dots, brackets and invisible direction marks
  let p = s.replace(/[\s\u00A0\u200E\u200F\u202A-\u202E\-.()]/g, "");
  if (p.startsWith("+962")) p = "0" + p.substring(4);
  else if (p.startsWith("00962")) p = "0" + p.substring(5);
  else if (p.startsWith("962") && p.length === 12) p = "0" + p.substring(3);
  else if (p.startsWith("7") && p.length === 9) p = "0" + p;
  return p;
}

/** null when the search is empty; otherwise %text% with \, % and _ escaped. */
export function likeContains(raw: string | null | undefined): string | null {
  if (raw == null || raw.trim() === "") return null;
  const t = raw.trim().replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
  return "%" + t + "%";
}

export function blankToNull(s: string | null | undefined): string | null {
  return s == null || s.trim() === "" ? null : s.trim();
}

/** Writes one audit_logs row. Call it inside the transaction of the action it records. */
export async function audit(
  actorId: number | null,
  action: string,
  entity: string | null,
  entityId: number | null,
  details: Record<string, unknown> | null,
): Promise<void> {
  await update(
    `INSERT INTO audit_logs (actor_id, action, entity, entity_id, details)
     VALUES (:actor, :action, :entity, :entityId, :details)`,
    { actor: actorId, action, entity, entityId, details: details == null ? null : JSON.stringify(details) },
  );
}

/** Jordan has kept UTC+3 all year since 2022. */
export const AMMAN_OFFSET_MS = 3 * 3600 * 1000;

/** Today's date in Amman, "YYYY-MM-DD". */
export function todayAmman(now = Date.now()): string {
  return new Date(now + AMMAN_OFFSET_MS).toISOString().slice(0, 10);
}

/** Date arithmetic on "YYYY-MM-DD" strings. */
export function addDays(date: string, days: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000);
}

/** java.time.LocalTime.toString(): "09:00" when the seconds are zero, else "09:00:30". */
export function localTime(t: string | null): string | null {
  if (t == null) return null;
  const [h, m, s = "00"] = t.split(":");
  const sec = s.split(".")[0];
  return sec === "00" ? `${h.padStart(2, "0")}:${m}` : `${h.padStart(2, "0")}:${m}:${sec}`;
}

/** BigDecimal-ish rounding to cents. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export const bool = (v: unknown): boolean => v === true || v === 1 || v === "1";

export { insert };
