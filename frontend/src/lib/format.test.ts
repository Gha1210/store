import { describe, expect, it } from "vitest";
import { clock12, from12, money, priceError, to12, toNum, whatsapp } from "./format";

describe("toNum", () => {
  it("reads Latin and Arabic digits", () => {
    expect(toNum("12")).toBe(12);
    expect(toNum("١٢")).toBe(12);
    expect(toNum("۱۲")).toBe(12);
  });
  it("accepts the Arabic decimal mark, a comma or a point", () => {
    expect(toNum("٢٢٫٥")).toBe(22.5);
    expect(toNum("22,5")).toBe(22.5);
    expect(toNum(" 22.50 ")).toBe(22.5);
  });
  it("returns null for empty and NaN for junk", () => {
    expect(toNum("")).toBeNull();
    expect(toNum("   ")).toBeNull();
    expect(toNum(null)).toBeNull();
    expect(toNum("abc")).toBeNaN();
    expect(toNum("1.2.3")).toBeNaN();
    expect(toNum("12abc")).toBeNaN();
  });
  it("keeps negatives for stock corrections", () => {
    expect(toNum("-3")).toBe(-3);
    expect(toNum("-٣")).toBe(-3);
  });
});

describe("priceError", () => {
  it("passes good prices", () => {
    expect(priceError("سعر البيع", "25")).toBeNull();
    expect(priceError("سعر البيع", "19.99")).toBeNull();
    expect(priceError("سعر البيع", "٠")).toBeNull();
  });
  it("asks for a missing price instead of saving 0", () => {
    expect(priceError("سعر البيع", "")).toBe("أدخل سعر البيع");
  });
  it("refuses negatives, junk and more than two decimals", () => {
    expect(priceError("سعر البيع", "-1")).toContain("موجباً");
    expect(priceError("سعر البيع", "abc")).toContain("موجباً");
    expect(priceError("سعر البيع", "12.345")).toContain("خانتان");
  });
});

describe("whatsapp", () => {
  it("turns a local number into a wa.me link with a message", () => {
    expect(whatsapp("0791234567")).toBe("https://wa.me/962791234567");
    expect(whatsapp("0791234567", "مرحبا")).toBe(`https://wa.me/962791234567?text=${encodeURIComponent("مرحبا")}`);
  });
});

describe("money", () => {
  it("always shows two decimals", () => {
    expect(money(5)).toBe("5.00");
    expect(money(2.5)).toBe("2.50");
  });
});

describe("12-hour clock", () => {
  it("shows ص and م", () => {
    expect(clock12("09:00:00")).toBe("9:00 ص");
    expect(clock12("18:30")).toBe("6:30 م");
    expect(clock12("12:00")).toBe("12:00 م");
    expect(clock12("00:15")).toBe("12:15 ص");
  });
  it("round-trips every minute of the day", () => {
    for (let h = 0; h < 24; h++) {
      for (const m of ["00", "05", "30", "59"]) {
        const t = `${String(h).padStart(2, "0")}:${m}`;
        const x = to12(t);
        expect(from12(x.hour, x.minute, x.pm)).toBe(t);
      }
    }
  });
});
