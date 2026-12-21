import { describe, expect, it } from "vitest";
import { garmentKey, personKeyOf, reusable, sourceOf } from "./fitting-rules";

describe("try-on studio rules", () => {
  it("hands back a try-on already made or being made, and makes a failed one again", () => {
    expect(reusable("DELIVERED")).toBe(true);
    expect(reusable("QUEUED")).toBe(true);
    expect(reusable("GENERATING")).toBe(true);
    expect(reusable("FAILED")).toBe(false);
    expect(reusable("WITHHELD")).toBe(false);
  });

  it("keys a look to the twin's version, so a new twin gets new looks", () => {
    expect(personKeyOf({ id: "t1", version: 3 }, 7)).toBe("t1:v3");
    expect(personKeyOf({ id: "t1", version: 4 }, 7)).not.toBe(personKeyOf({ id: "t1", version: 3 }, 7));
    expect(personKeyOf(null, 7)).toBe("persona-2:v7");
  });

  it("names where a garment came from", () => {
    expect(sourceOf({ owned: true })).toBe("CLOSET");
    expect(sourceOf({ owned: false })).toBe("UPLOAD");
  });

  it("matches the same garment by the piece or by the shop colour, never both", () => {
    expect(garmentKey({ ownPieceId: "o1" })).toEqual({ ownPieceId: "o1" });
    expect(garmentKey({ variantId: "v1" })).toEqual({ variantId: "v1" });
  });
});
