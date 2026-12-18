import { describe, expect, it } from "vitest";
import { alike, closest, find, forShopper, palette, spread, taste, unit, type Piece } from "./shelf";

const NOW = Date.parse("2026-12-17");
const p = (id: string, o: Partial<Piece> = {}): Piece => ({
  variantId: id, productId: o.productId ?? `p-${id}`, pageId: "m1", title: "Plain cotton tee", category: "t-shirt", maker: "Rebero Threads", words: "cotton jersey", priceRwf: 9000,
  colourName: "Black", colourHex: "#111111", sizes: ["M", "L"], createdAt: new Date(NOW), featured: false, look: unit([1, 0, 0]), ...o,
});
const PIECES = [
  p("tee"),
  p("shirt-blue", { title: "Point-collar office shirt", category: "shirt", priceRwf: 27500, colourName: "Petrol blue", colourHex: "#2B4EA2", pageId: "m2", look: unit([0, 1, 0]) }),
  p("shirt-red", { title: "Point-collar office shirt", category: "shirt", priceRwf: 27500, colourName: "Wine", colourHex: "#B01020", pageId: "m2", productId: "p-shirt-blue", look: unit([0, 0.9, 0.3]) }),
  p("samue", { title: "Samue work jacket", category: "jacket", priceRwf: 39000, colourName: "Deep indigo", colourHex: "#2B4EA2", pageId: "m3", look: unit([0, 0.2, 1]) }),
];
const scored = (signals: Parameters<typeof taste>[0] = []) => forShopper(PIECES, taste(signals, PIECES, NOW), new Map([["p-tee", 9]]), "M", NOW);
const intent = { colours: [], categories: [], budgetMax: null, occasion: null };
const ids = (s: { piece: Piece }[]) => s.map((x) => x.piece.variantId);

describe("the shelf", () => {
  it("starts a new shopper with what others try", () => expect(ids(spread(scored()))[0]).toBe("tee"));

  it("follows what a shopper bought and saved, and shows the colour they haven't tried", () => {
    const list = ids(spread(scored([{ variantId: "shirt-blue", weight: 3, at: new Date(NOW) }])));
    expect(list[0]).toBe("shirt-red");
    expect(list).toHaveLength(3); // one card per garment
  });

  it("forgets slowly: a purchase today outweighs an old one", () => {
    const t = taste([{ variantId: "tee", weight: 5, at: new Date(NOW - 180 * 86400_000) }, { variantId: "samue", weight: 5, at: new Date(NOW) }], PIECES, NOW);
    expect(t.kinds.get("jacket")!).toBeGreaterThan(t.kinds.get("top")! * 10);
  });
});

describe("search", () => {
  it("holds kind, colour and price", () => {
    expect(ids(find(scored(), "blue shirt", { ...intent, colours: ["blue"], categories: ["shirt"] }))).toEqual(["shirt-blue"]);
    expect(ids(find(scored(), "under 20000", { ...intent, budgetMax: 20000 }))).toEqual(["tee"]);
    expect(ids(find(scored(), "veste", intent))).toEqual(["samue"]);
    expect(ids(find(scored(), "t-shirt", intent))).toEqual(["tee"]);
  });

  it("finds names and makers, half typed or mistyped", () => {
    for (const q of ["samue", "sam", "samuee", "jaket samue"].slice(0, 3)) expect(ids(find(scored(), q, intent))).toEqual(["samue"]);
    expect(ids(find(scored(), "rebero tee", intent))).toContain("tee");
    expect(ids(find(scored(), "ofice shirt", intent))).toEqual(["shirt-blue"]);
  });

  it("finds nothing rather than something else", () => expect(find(scored(), "umbrella", intent)).toEqual([]));

  it("reads a misspelled kind, and offers the closest when nothing fits", () => {
    expect(ids(find(scored(), "tshrt", intent))).toEqual(["tee"]);
    expect(ids(find(scored(), "jaket", intent))).toEqual(["samue"]);
    const green = { ...intent, colours: ["green"], categories: ["shirt"] };
    expect(find(scored(), "green shirt", green)).toEqual([]);
    expect(ids(closest(scored(), "green shirt", green))).toHaveLength(1);
    expect(closest(scored(), "umbrella", intent)).toEqual([]);
  });

  it("finds look-alikes of a picture", () => expect(ids(alike(scored(), [0, 0, 2]))[0]).toBe("samue"));
});

describe("palette", () => {
  const s = (hex: string, weight = 1, days = 0) => ({ variantId: hex, hex, weight, at: new Date(NOW - days * 86400_000) });

  it("says nothing until there is enough to go on", () => {
    expect(palette([s("#2B4EA2"), s("#2B4EA2")], NOW)).toEqual([]);
  });

  it("puts the colours kept and shared first, with the shade chosen most", () => {
    const out = palette([s("#2B4EA2", 4), s("#1E3A8A"), s("#B01020", 3), s("#111111")], NOW);
    expect(out.map((h) => h.word)).toEqual(["blue", "red"]);
    expect(out[0].hex).toBe("#2b4ea2");
  });

  it("lets old choices fade", () => {
    const out = palette([s("#2B4EA2", 3, 200), s("#0F8A5F", 3)], NOW);
    expect(out[0].word).toBe("green");
  });

  it("shows a two-family shade once", () => {
    const out = palette([s("#D9531E", 5)], NOW);
    expect(out).toHaveLength(1);
  });
});

describe("palette families", () => {
  it("calls a muted mid-tone neutral, not black or white", () => {
    const out = palette([{ variantId: "k", hex: "#736854", weight: 4, at: new Date(NOW) }], NOW);
    expect(out.map((h) => h.word)).toEqual(["neutral"]);
  });
});
