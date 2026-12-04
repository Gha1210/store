import { describe, expect, it } from "vitest";
import { swatchFor } from "./colors";

describe("swatchFor", () => {
  it("knows common Arabic colour names, longest match first", () => {
    expect(swatchFor("أسود")).toBe("#1c1a1d");
    expect(swatchFor("كحلي")).toBe("#1f2a4d");
    expect(swatchFor("اوف وايت")).toBe("#f1e8d2");
  });
  it("accepts hex codes and English names", () => {
    expect(swatchFor("#abc")).toBe("#abc");
    expect(swatchFor("Navy")).toBe("#1f2a4d");
  });
  it("returns null when it can't tell", () => {
    expect(swatchFor("")).toBeNull();
    expect(swatchFor(null)).toBeNull();
    expect(swatchFor("لون غريب")).toBeNull();
  });
});
