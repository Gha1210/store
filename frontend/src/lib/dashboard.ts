// Date ranges and number formatting for the admin dashboard. Kept free of React so they can be unit-tested.

export type Preset = "today" | "7" | "30" | "month" | "custom";

/** A date in Amman as YYYY-MM-DD (today by default). */
export const ammanToday = (now: Date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman" }).format(now);

/** YYYY-MM-DD minus n calendar days. */
export const minusDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

/** 1,234 or 1,234.50; negatives get a real minus sign kept on the left inside Arabic (RTL) text. */
export const num = (n: number) => {
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
  return n < 0 ? `‎−${s}` : s;
};

/** The [from, to] days a preset covers, both included. Custom needs from <= to, otherwise null. */
export function rangeFor(preset: Preset, from: string, to: string, today: string = ammanToday()): [string, string] | null {
  if (preset === "today") return [today, today];
  if (preset === "7") return [minusDays(today, 6), today];
  if (preset === "30") return [minusDays(today, 29), today];
  if (preset === "month") return [`${today.slice(0, 8)}01`, today];
  return from && to && from <= to ? [from, to] : null;
}
