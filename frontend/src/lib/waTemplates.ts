// Ready WhatsApp messages for an order, written to the customer (feminine), opened with wa.me so the
// employee can still read and change the text before sending.
import type { OrderDetail } from "@/lib/types";

export type WaTemplate = { key: string; label: string; text: string };

const jd = (n: number) => `${n.toFixed(2)} د.أ`;

function itemsText(o: Pick<OrderDetail, "items">): string {
  return o.items.map((i) => `- ${i.productName} (${i.color} / ${i.size})${i.qty > 1 ? ` × ${i.qty}` : ""}`).join("\n");
}

/** Which messages fit the order right now; the first one is the most likely. */
export function waTemplates(
  o: Pick<OrderDetail, "orderNo" | "customerName" | "status" | "paymentMethod" | "paymentStatus" | "grandTotal" | "governorate" | "address" | "items">,
  cliqAlias?: string | null,
): WaTemplate[] {
  const hi = `مرحباً ${o.customerName}، معك متجر AYLA.`;
  const out: WaTemplate[] = [];
  const waiting = o.status === "PENDING_PAYMENT" || o.status === "PREPARING";

  if (waiting) {
    out.push({
      key: "confirm", label: "تأكيد الطلب",
      text: `${hi}\nوصلنا طلبك رقم ${o.orderNo}:\n${itemsText(o)}\nالمجموع ${jd(o.grandTotal)} شامل التوصيل.\nالتوصيل إلى: ${o.governorate}، ${o.address}\nهل التفاصيل صحيحة؟`,
    });
  }
  if (o.paymentMethod === "CLIQ" && o.paymentStatus !== "PAID" && waiting) {
    out.push({
      key: "cliq", label: "طلب تحويل كليك",
      text: `${hi}\nلإتمام طلبك رقم ${o.orderNo} حوّلي ${jd(o.grandTotal)} على كليك${cliqAlias ? `: ${cliqAlias}` : ""}، وأرسلي لنا صورة التحويل هنا. شكراً لك.`,
    });
  }
  if (o.status === "SHIPPED") {
    const cod = o.paymentMethod === "COD" && o.paymentStatus !== "PAID";
    out.push({
      key: "shipped", label: "تم الشحن",
      text: `${hi}\nطلبك رقم ${o.orderNo} انشحن، والمندوب رح يتواصل معك قبل التوصيل.${cod ? `\nالمبلغ عند الاستلام: ${jd(o.grandTotal)}.` : ""}\nبتقدري تفحصي القطع قبل الاستلام.`,
    });
  }
  if (o.status === "DELIVERED") {
    out.push({
      key: "thanks", label: "شكراً بعد التسليم",
      text: `${hi}\nإن شاء الله وصلك طلبك رقم ${o.orderNo} وعجبك. شكراً لثقتك فينا، وبنستنى رأيك.`,
    });
  }
  out.push({ key: "general", label: "رسالة عامة", text: `${hi}\nبخصوص طلبك رقم ${o.orderNo}: ` });
  return out;
}
