import { describe, expect, it } from "vitest";
import { dressingOrder } from "./layers";
import { kigaliDay, type Owned, outfitKey, pickOutfits, weatherWords } from "./morning-rules";

const p = (id: string, category: string, colourHex: string): Owned => ({ kind: "OWN", id, category, title: id, colourHex, cutoutPath: `${id}.png` });
const closet = [p("navy-shirt", "shirt", "#283450"), p("cream-top", "top", "#efe6d6"), p("khaki-skirt", "skirt", "#8a7a55"), p("pink-dress", "dress", "#d81b60")];

describe("morning mirror", () => {
  it("builds one-pieces and agreeing top + skirt pairs, skirt first", () => {
    const picks = pickOutfits(closet, null);
    expect(picks.some((o) => o.items.length === 1 && o.items[0].id === "pink-dress")).toBe(true);
    const pair = picks.find((o) => o.items.length === 2)!;
    expect(pair.items[0].category).toBe("skirt");
  });
  it("prefers darker clothes when it rains and lighter ones when it is hot", () => {
    const rain = pickOutfits(closet, { place: "Kigali", tempC: 22, rain: true, code: 61 })[0];
    const hot = pickOutfits(closet, { place: "Kigali", tempC: 30, rain: false, code: 0 })[0];
    expect(rain.items.map((i) => i.id)).toContain("navy-shirt");
    expect(hot.items.map((i) => i.id)).toContain("cream-top");
    expect(rain.reason).toMatch(/Showers/);
  });
  it("ranks what was worn in the last days lower", () => {
    const first = pickOutfits(closet, null)[0];
    const next = pickOutfits(closet, null, new Set(first.items.map((i) => i.id)))[0];
    expect(outfitKey(next.items)).not.toBe(outfitKey(first.items));
  });
  it("says the weather in a few words, in Kigali time", () => {
    expect(weatherWords({ place: "Kigali", tempC: 24.4, rain: true, code: 61 })).toBe("24° · showers");
    expect(kigaliDay(new Date("2026-12-18T23:30:00Z"))).toEqual({ day: "2026-12-19", hour: 1 });
  });
  it("dresses one-pieces, then skirts, then tops", () => {
    expect(dressingOrder([p("t", "top", "#fff"), p("s", "skirt", "#000")]).map((x) => x.id)).toEqual(["s", "t"]);
  });

  it("never claims dark colours for a bright outfit on a rainy day", () => {
    const pink = { kind: "OWN" as const, id: "p", category: "dress", title: "Dress", colourHex: "#e0157a", cutoutPath: "p.png" };
    const navy = { kind: "OWN" as const, id: "n", category: "dress", title: "Dress", colourHex: "#1b2340", cutoutPath: "n.png" };
    const picks = pickOutfits([pink, navy], { tempC: 21, rain: true, code: 61 } as never);
    expect(picks[0].items[0].id).toBe("n");
    expect(picks.find((p) => p.items[0].id === "n")?.reason).toBe("Showers today: darker colours");
    expect(picks.find((p) => p.items[0].id === "p")?.reason).toBe("Showers today: take an umbrella");
  });
});
