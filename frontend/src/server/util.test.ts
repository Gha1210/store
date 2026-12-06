import { describe, expect, it } from "vitest";
import { normalizePhone } from "./util";

describe("normalizePhone", () => {
  it.each([
    ["0791234567", "0791234567"],
    ["079 123 4567", "0791234567"],
    ["079-123-4567", "0791234567"],
    ["079.123.4567", "0791234567"],
    ["+962791234567", "0791234567"],
    ["00962791234567", "0791234567"],
    ["962791234567", "0791234567"],
    ["791234567", "0791234567"],
    ["٠٧٩١٢٣٤٥٦٧", "0791234567"], // Arabic-Indic digits
    ["۰۷۹۱۲۳۴۵۶۷", "0791234567"], // Persian digits
    ["(079) 1234567", "0791234567"],
  ])("%s -> %s", (raw, expected) => {
    expect(normalizePhone(raw)).toBe(expected);
  });

  it.each(["12345", "0691234567"])("leaves %s alone so validation can reject it", (raw) => {
    expect(normalizePhone(raw)).toBe(raw);
  });

  it("turns null into an empty string", () => {
    expect(normalizePhone(null)).toBe("");
  });

  it("strips invisible direction marks from pasted numbers", () => {
    expect(normalizePhone("‎0791234567‏")).toBe("0791234567");
  });
});
