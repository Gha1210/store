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
