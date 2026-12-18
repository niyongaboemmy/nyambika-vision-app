import { describe, expect, it } from "vitest";
import { sewMessage, sewSpec } from "./sew-rules";

const BODY = { heightCm: 165, bustCm: 90, waistCm: 72, hipsCm: 97, shoulderCm: 38, sleeveCm: 58, neckCm: 34 };
const at = (rows: { key: string; cm: number | null; how: string }[], key: string) => rows.find((r) => r.key === key);

describe("sewing measurements", () => {
  it("a sleeveless dress: body with room, length from the try-on, no sleeve", () => {
    // From the teal dress on the test twin: neck 0.16, hem 0.55 of her height.
    const s = sewSpec("dress", BODY, "TWIN", "M", { top: 0.18, hem: 0.5504, sleeve: null, neck: 0.1601, waist: 0.3991, hip: 0.5197 });
    expect(at(s.rows, "bust")).toMatchObject({ cm: 96, how: "TWIN" });
    expect(at(s.rows, "waist")?.cm).toBe(76);
    expect(at(s.rows, "hips")?.cm).toBe(103);
    expect(at(s.rows, "length")).toMatchObject({ cm: 65, how: "TRYON" }); // (0.5504 - 0.1601) * 165 + 1
    expect(at(s.rows, "sleeve")).toMatchObject({ cm: null, how: "TRYON" });
    expect(s.detected).toBe(true);
    expect(s.size).toBe("M");
  });

  it("a long-sleeved shirt: neck, sleeve from the try-on, never longer than the arm", () => {
    const s = sewSpec("shirt", BODY, "MEASURED", "M", { top: 0.17, hem: 0.46, sleeve: 0.52, neck: 0.16, waist: 0.4, hip: 0.52 });
    expect(at(s.rows, "neck")?.cm).toBe(36);
    expect(at(s.rows, "sleeve")).toMatchObject({ cm: 60, how: "TRYON" }); // 62 by the drop, capped at arm + 2
    expect(at(s.rows, "hips")).toBeUndefined();
  });

  it("a skirt: waist to hem from the try-on; no try-on gives usual lengths", () => {
    const s = sewSpec("skirt", BODY, "TWIN", "M", { top: 0.39, hem: 0.71, sleeve: null, neck: 0.16, waist: 0.4, hip: 0.52 });
    expect(at(s.rows, "skirtLength")).toMatchObject({ cm: 51, how: "TRYON" });
    expect(at(s.rows, "shoulder")).toBeUndefined();
    const none = sewSpec("dress", BODY, "TWIN", "M", null);
    expect(at(none.rows, "length")).toMatchObject({ cm: 98, how: "USUAL" });
    expect(none.detected).toBe(false);
  });

  it("writes a message a tailor understands", () => {
    expect(sewMessage("Aline", "Dress", "M", "https://x/sew/abc")).toBe("Aline would like this sewn: dress, size M. Measurements and pictures: https://x/sew/abc");
  });
});
