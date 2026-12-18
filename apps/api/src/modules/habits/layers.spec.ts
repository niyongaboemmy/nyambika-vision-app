import { describe, expect, it } from "vitest";
import { dress, dressingOrder } from "./layers";

const png = Buffer.from("png");
const deps = (verdicts: boolean[]) => {
  const calls: string[] = [];
  return {
    calls,
    deps: {
      ai: { post: async (_: string, body: { garment_category: string }) => { calls.push(body.garment_category); const ok = verdicts.shift(); return { status: ok ? "DELIVERED" : "WITHHELD", image_b64: ok ? png.toString("base64") : null, guard: { passed: Boolean(ok), reasons: ok ? [] : ["garment_fidelity_low"] } }; } },
      twins: { current: async () => ({ id: "t1", version: 2 }), personaVersion: () => 1, renderSource: async () => ({ image: png }) },
      prisma: { shopperPrefs: { findUnique: async () => null }, pageRegion: { findUnique: async () => null } },
      storage: { read: async () => png },
    } as never,
  };
};

describe("dressing a twin in layers", () => {
  it("puts one-piece garments on first, then bottoms, then tops", () => {
    expect(dressingOrder([{ category: "shirt" }, { category: "skirt" }, { category: "dress" }]).map((l) => l.category)).toEqual(["dress", "skirt", "shirt"]);
  });

  it("says which layer the guard held back, and stops there", async () => {
    const { deps: d, calls } = deps([true, false]);
    const top = { id: "top", category: "shirt", cutoutPath: "t.png" };
    const skirt = { id: "skirt", category: "skirt", cutoutPath: "s.png" };
    const r = await dress(d, "u1", [top, skirt], "r");
    expect(calls).toEqual(["skirt", "shirt"]);
    expect(r.status).toBe("WITHHELD");
    expect(r.held).toBe(top);
    expect(r.twinKey).toBe("t1:v2");
  });

  it("delivers when every layer passes", async () => {
    const r = await dress(deps([true, true]).deps, "u1", [{ category: "skirt", cutoutPath: "s" }, { category: "top", cutoutPath: "t" }], "r");
    expect(r.status).toBe("DELIVERED");
    expect(r.held).toBeUndefined();
  });
});
