import { describe, expect, it } from "vitest";
import { dayOf, hintText, lastFor, named, occasionOf, suggestNext } from "./diary-rules";

const day = (d: string) => new Date(`${d}T12:00:00Z`);

describe("look diary", () => {
  it("reads a wardrobe event's occasion", () => {
    expect(occasionOf("Wedding")).toBe("wedding");
    expect(occasionOf("Ubukwe bwa Diane")).toBe("wedding");
    expect(occasionOf("Umuganura with the family")).toBe("family");
    expect(occasionOf("Sunday mass")).toBe("church");
    expect(occasionOf("dinner")).toBeNull();
  });

  it("names a piece by its colour", () => {
    expect(named("Dress", "#e0157a")).toBe("the pink dress");
    expect(named("Green kitenge", "#2e8b3a")).toBe("the green kitenge");
    expect(named("Top", null)).toBe("the top");
  });

  it("finds the last time and suggests something unlike it, not worn lately", () => {
    const now = day("2026-12-18");
    const entries = [
      { id: "a", title: "Dress", colourHex: "#e0157a", wornOn: day("2026-08-06"), occasion: "family" },
      { id: "b", title: "Dress", colourHex: "#1b2340", wornOn: day("2026-11-01"), occasion: "church" },
      { id: "c", title: "Top", colourHex: "#2b4da2", wornOn: day("2026-12-10"), occasion: "office" },
    ];
    const last = lastFor(entries, "family")!;
    expect(last.id).toBe("a");
    const pick = suggestNext(last, [
      { id: "1", title: "Dress", colourHex: "#e3157c", image: null, source: "OWN", sourceId: "1" }, // as pink as last time
      { id: "2", title: "Top", colourHex: "#2b4da2", image: null, source: "OWN", sourceId: "2" }, // worn 8 days ago
      { id: "3", title: "Dress", colourHex: "#d4a017", image: null, source: "OWN", sourceId: "3" }, // gold: unlike pink
    ], entries, now);
    expect(pick?.id).toBe("3");
    expect(hintText("family", last, pick)).toBe("Last family event (August) you wore the pink dress. Try the yellow dress?");
    expect(lastFor(entries, "wedding")).toBeNull();
    // A dress last time: another dress beats a stronger colour change in a top.
    const dress = { ...last, category: "dress" };
    expect(suggestNext(dress, [
      { id: "4", title: "Top", colourHex: "#1f9e4a", image: null, source: "OWN", sourceId: "4", category: "top" },
      { id: "5", title: "Dress", colourHex: "#d4a017", image: null, source: "OWN", sourceId: "5", category: "dress" },
    ], entries, now)?.id).toBe("5");
    // The pink dress itself was last worn in August (over 90 days), but it is what they wore last time.
    expect(suggestNext(dress, [{ id: "6", title: "Dress", colourHex: "#e0157a", image: null, source: "OWN", sourceId: "6", category: "dress" }], entries, now)).toBeNull();
  });

  it("keeps the Kigali day at noon UTC", () => {
    expect(dayOf("2026-12-18").toISOString()).toBe("2026-12-18T12:00:00.000Z");
    // 23:30 UTC is already the next day in Kigali.
    expect(dayOf(null, new Date("2026-12-18T23:30:00Z")).toISOString()).toBe("2026-12-19T12:00:00.000Z");
  });
});
