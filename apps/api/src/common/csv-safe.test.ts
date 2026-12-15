import { describe, expect, it } from "vitest";
import { csvSafe } from "./csv-safe.js";

describe("csvSafe", () => {
  it("keeps ordinary values", () => {
    expect(csvSafe("Olivia Novak")).toBe("Olivia Novak");
    expect(csvSafe(null)).toBe("");
    expect(csvSafe("2026-12-15T00:00:00.000Z")).toBe("2026-12-15T00:00:00.000Z");
  });

  it("disarms cells a spreadsheet would run as a formula", () => {
    for (const start of ["=", "+", "-", "@", "\t", "\r"]) {
      expect(csvSafe(`${start}HYPERLINK("x")`)).toBe(`'${start}HYPERLINK("x")`);
    }
  });
});
