import { bodyFromShirt, bodySize, MEN_SIZE_PREFILL, recommendSize, sits, TWIN_SIZE_PREFILL, usualChart } from "@nyambika/contracts";
import { describe, expect, it } from "vitest";

describe("sizes", () => {
  it("reads a body from a shirt that fits", () => {
    expect(bodyFromShirt(54, "REGULAR", "MEN")).toEqual({ bustCm: 98, waistCm: 84, hipsCm: 98 }); // a man's M
    for (const g of ["MEN", "WOMEN"]) for (let w = 36; w <= 76; w++) for (const s of ["CLOSE", "REGULAR", "LOOSE"] as const) {
      const b = bodyFromShirt(w, s, g);
      expect(b.waistCm).toBeGreaterThanOrEqual(50);
      expect(Object.values(b).every(Number.isInteger)).toBe(true);
    }
  });

  it("puts every usual body in its own size when the maker has no chart", () => {
    for (const [g, table] of [["MEN", MEN_SIZE_PREFILL], ["WOMEN", TWIN_SIZE_PREFILL]] as const)
      for (const [size, m] of Object.entries(table)) {
        expect(recommendSize(m, usualChart(g), "dress")?.size).toBe(size);
        expect(bodySize(m, g)).toBe(size);
      }
  });

  it("says where a size is tight or loose", () => {
    const chart = usualChart("MEN");
    const m = MEN_SIZE_PREFILL.L;
    expect(sits(m, chart.find((r) => r.size === "S")!, "shirt").every((a) => a.offCm > 0)).toBe(true);
    expect(sits(m, chart.find((r) => r.size === "L")!, "shirt").every((a) => a.offCm === 0)).toBe(true);
    expect(sits(m, chart.find((r) => r.size === "XXL")!, "shirt").every((a) => a.offCm < 0)).toBe(true);
  });
});
