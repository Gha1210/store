import { describe, expect, it } from "vitest";
import { waTemplates } from "./waTemplates";

const base = {
  orderNo: "A-261206-001", customerName: "سارة", status: "PREPARING" as const, paymentMethod: "COD" as const,
  paymentStatus: "UNPAID" as const, grandTotal: 27.5, governorate: "عمّان", address: "الجبيهة",
  items: [{ productName: "فستان", color: "أسود", size: "M", qty: 2 }] as never,
};

describe("WhatsApp templates", () => {
  it("offers confirm first for a new order, with the pieces and total", () => {
    const t = waTemplates(base);
    expect(t.map((x) => x.key)).toEqual(["confirm", "general"]);
    expect(t[0].text).toContain("- فستان (أسود / M) × 2");
    expect(t[0].text).toContain("27.50 د.أ");
  });

  it("asks for the CliQ transfer with the alias when unpaid", () => {
    const t = waTemplates({ ...base, status: "PENDING_PAYMENT", paymentMethod: "CLIQ", paymentStatus: "AWAITING_TRANSFER" }, "AYLASTORE");
    expect(t.find((x) => x.key === "cliq")?.text).toContain("كليك: AYLASTORE");
  });

  it("mentions cash on delivery only when it is still to pay", () => {
    expect(waTemplates({ ...base, status: "SHIPPED" })[0].text).toContain("عند الاستلام");
    expect(waTemplates({ ...base, status: "SHIPPED", paymentStatus: "PAID" })[0].text).not.toContain("المبلغ عند الاستلام");
  });

  it("thanks after delivery and keeps a general message last", () => {
    const t = waTemplates({ ...base, status: "DELIVERED" });
    expect(t.map((x) => x.key)).toEqual(["thanks", "general"]);
  });
});
