import { describe, expect, it } from "vitest";
import { closeness } from "./own.module";

describe("closeness (ranking what is for sale like a snapped piece)", () => {
  it("is 1 for the same colour and 0 across the cube", () => {
    expect(closeness("#2b4da2", "#2b4da2")).toBe(1);
    expect(closeness("#000000", "#ffffff")).toBeCloseTo(0, 2);
  });
  it("puts a near shade above a far colour", () => {
    expect(closeness("#49736f", "#4c7a72")).toBeGreaterThan(closeness("#49736f", "#c9a23a"));
  });
});
