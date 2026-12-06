import { describe, expect, it } from "vitest";
import { addLine, itemCount, itemsTotal, MAX_QTY, parse, setQty, type CartLine } from "./cart";

const line = (variantId: number, qty = 1, price = 10): CartLine => ({
  variantId, productId: 1, name: "فستان", color: "أسود", size: "M", price, imageUrl: null, qty,
});

describe("cart", () => {
  it("adds a new piece and merges the same piece", () => {
    const a = addLine([], line(1, 2));
    const b = addLine(a, line(1, 3));
    expect(b).toHaveLength(1);
    expect(b[0].qty).toBe(5);
    expect(addLine(b, line(2))).toHaveLength(2);
  });

  it("never goes above the limit (stock or the shop maximum)", () => {
    expect(addLine([line(1, 2)], line(1, 5), 4)[0].qty).toBe(4);
    expect(addLine([], line(1, 50))[0].qty).toBe(MAX_QTY);
    expect(setQty([line(1)], 1, 99)[0].qty).toBe(MAX_QTY);
  });

  it("a merge picks up the newest price and picture", () => {
    expect(addLine([line(1, 1, 10)], line(1, 1, 12))[0].price).toBe(12);
  });

  it("quantity 0 removes the piece", () => {
    expect(setQty([line(1), line(2)], 1, 0).map((l) => l.variantId)).toEqual([2]);
  });

  it("counts pieces and totals without float noise", () => {
    const lines = [line(1, 3, 4.1), line(2, 1, 0.2)];
    expect(itemCount(lines)).toBe(4);
    expect(itemsTotal(lines)).toBe(12.5);
  });

  it("drops anything malformed in storage", () => {
    expect(parse(null)).toEqual([]);
    expect(parse("not json")).toEqual([]);
    expect(parse("{}")).toEqual([]);
    expect(parse(JSON.stringify([line(1), { variantId: "x" }, { ...line(2), qty: 0 }]))).toHaveLength(1);
  });
});
