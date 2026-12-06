import { describe as suite, expect, it } from "vitest";
import { actorText, describe, entityHref, type ActivityEntry } from "./activity";

const entry = (p: Partial<ActivityEntry>): ActivityEntry => ({
  key: "a1", at: "2026-12-06T10:00:00Z", actorId: 1, actorName: "سارة", actorRole: "EMPLOYEE",
  action: "ORDER_CREATED", group: "orders", entity: "order", entityId: 5, label: "A-261206-001", details: null, ...p,
});

suite("activity sentences", () => {
  it("names the order and its status move", () => {
    const r = describe(entry({ action: "ORDER_STATUS", details: { from: "PREPARING", to: "SHIPPED" } }));
    expect(r.title).toContain("A-261206-001");
    expect(r.detail).toBe("قيد التجهيز ← تم الشحن");
  });

  it("shows only the product fields that changed", () => {
    const r = describe(entry({ action: "PRODUCT_UPDATED", group: "stock", entity: "product",
      details: { name: "بلوزة", salePrice: [20, 18] } }));
    expect(r.detail).toBe("سعر البيع 20.00 د.أ ← 18.00 د.أ");
  });

  it("lists changed settings only", () => {
    const r = describe(entry({ action: "SETTINGS_UPDATED", group: "settings", entity: "app_settings", entityId: null,
      details: { before: { deliveryFee: 2, cliqAlias: "A" }, after: { deliveryFee: 3, cliqAlias: "A" } } }));
    expect(r.detail).toBe("رسوم التوصيل: 2 ← 3");
  });

  it("calls website orders the customer's, and other unknown actors the system", () => {
    expect(actorText(entry({ actorId: null, actorName: null }))).toBe("زبونة من الموقع");
    expect(actorText(entry({ actorId: null, actorName: null, group: "team" }))).toBe("النظام");
  });

  it("links to pages that still exist", () => {
    expect(entityHref(entry({}))).toBe("/admin/orders/5");
    expect(entityHref(entry({ action: "ORDER_DELETED" }))).toBeNull();
    expect(entityHref(entry({ entity: "app_settings", entityId: null }))).toBeNull();
  });

  it("falls back to the raw action name", () => {
    expect(describe(entry({ action: "SOMETHING_NEW" })).title).toBe("SOMETHING_NEW");
  });
});
