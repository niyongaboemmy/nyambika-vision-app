import { harmony, hsl, slotOf } from "../wardrobe/outfit-rules";

/** Towns for the weather. Only the town is ever sent to the weather service, never the person or their position. */
export const PLACES: Record<string, { lat: number; lon: number }> = {
  Kigali: { lat: -1.95, lon: 30.06 },
  Musanze: { lat: -1.5, lon: 29.63 },
  Huye: { lat: -2.6, lon: 29.74 },
  Rubavu: { lat: -1.68, lon: 29.26 },
  Rusizi: { lat: -2.48, lon: 28.9 },
  Nyagatare: { lat: -1.3, lon: 30.33 },
  Muhanga: { lat: -2.08, lon: 29.75 },
  Rwamagana: { lat: -1.95, lon: 30.43 },
};

export interface Weather { place: string; tempC: number; rain: boolean; code: number }

/** A piece the shopper owns: bought in the shop (VARIANT) or added to their closet (OWN). */
export interface Owned { kind: "VARIANT" | "OWN"; id: string; category: string; title: string; colourHex: string; cutoutPath: string }

export interface Pick { items: Owned[]; score: number; reason: string }

const kindOf = (c: string) => slotOf(c === "t-shirt" ? "top" : c);

/** Today in Kigali, as YYYY-MM-DD, and the hour there (the morning picture follows local time). */
export function kigaliDay(now = new Date()) {
  const k = new Date(now.getTime() + 2 * 3600_000);
  return { day: k.toISOString().slice(0, 10), hour: k.getUTCHours() };
}

/** Short words for the weather: "24° · showers". */
export function weatherWords(w: Weather | null) {
  if (!w) return "";
  return `${Math.round(w.tempC)}° · ${w.rain ? "showers" : w.tempC >= 27 ? "hot" : w.tempC < 18 ? "cool" : "mild"}`;
}

/** How well one outfit suits the day: warm days like light pieces, cool days layers, rain darker colours. */
function dayFit(items: Owned[], w: Weather | null): { score: number; why: string } {
  if (!w) return { score: 0, why: "" };
  const light = items.reduce((s, i) => s + hsl(i.colourHex).l, 0) / items.length;
  let score = 0;
  let why = "";
  // Each reason says only what is true of this outfit.
  if (w.rain) {
    score += (0.55 - light) * 2; // dark colours hide the splashes
    why = light < 0.45 ? "Showers today: darker colours" : "Showers today: take an umbrella";
  } else if (w.tempC >= 27) {
    score += items.some((i) => i.category === "jacket") ? -1 : 0.3;
    score += (light - 0.5) * 1.2; // light colours stay cooler
    why = light >= 0.55 ? "A hot day: light and easy" : "A hot day: stay in the shade";
  } else if (w.tempC < 18) {
    const covered = items.some((i) => ["jacket", "shirt"].includes(i.category));
    score += covered ? 0.8 : -0.2;
    why = covered ? "A cool morning: covered up" : "A cool morning: add a layer";
  } else {
    why = "Mild today";
  }
  return { score, why };
}

/**
 * Outfits from what someone owns, best first: each one-piece alone, and each top with each skirt whose colours agree.
 * Pieces worn in the last few days rank lower, so the mornings vary.
 */
export function pickOutfits(owned: Owned[], weather: Weather | null, recent: Set<string> = new Set()): Pick[] {
  const full = owned.filter((o) => kindOf(o.category) === "FULL");
  const tops = owned.filter((o) => kindOf(o.category) === "TOP");
  const bottoms = owned.filter((o) => kindOf(o.category) === "BOTTOM");
  const outfits: Owned[][] = [...full.map((f) => [f]), ...tops.flatMap((t) => bottoms.filter((b) => harmony(t.colourHex, b.colourHex).ok).map((b) => [b, t]))];
  if (!outfits.length) outfits.push(...tops.map((t) => [t])); // only tops: one at a time still works
  return outfits
    .map((items) => {
      const fit = dayFit(items, weather);
      const pair = items.length === 2 ? harmony(items[0].colourHex, items[1].colourHex).score : 0.5;
      const worn = items.filter((i) => recent.has(i.id)).length;
      return { items, score: fit.score + pair - worn * 1.5, reason: fit.why };
    })
    .sort((a, b) => b.score - a.score);
}

/** Same outfit, whatever order its pieces came in. */
export const outfitKey = (items: { id: string }[]) => items.map((i) => i.id).sort().join("+");
