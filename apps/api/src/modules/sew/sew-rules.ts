import type { Measurements } from "@nyambika/contracts";

/** Where the garment sits on the person in the try-on, as fractions of their height (apps/ai extent.py). */
export interface Extent { top: number; hem: number; sleeve: number | null; neck: number; waist: number; hip: number }

/** Where a number came from: their own measurements, their twin's size (±3 cm), the try-on, or a usual length. */
export type How = "MEASURED" | "TWIN" | "TRYON" | "USUAL";
export interface Row { key: string; label: string; cm: number | null; how: How }
export interface Spec { size: string | null; rows: Row[]; detected: boolean }

const KIND: Record<string, "dress" | "top" | "shirt" | "skirt" | "set"> = {
  dress: "dress", gown: "dress", top: "top", "t-shirt": "top", tee: "top", blouse: "top", shirt: "shirt", skirt: "skirt", set: "set",
};
export const kindOf = (category: string) => KIND[category] ?? "top";

/**
 * Room a tailor adds over the body for each kind of garment (cm): enough to move in, not a loose fit. The tailor
 * still decides; these are the numbers to start from.
 */
const EASE = {
  dress: { bust: 6, waist: 4, hips: 6 },
  top: { bust: 8, waist: 8, hips: 8 },
  shirt: { bust: 10, waist: 10, hips: 10 },
  skirt: { bust: 0, waist: 2, hips: 6 },
} as const;

/** Usual lengths when the try-on does not show the garment clearly (cm, from the shoulder or, for a skirt, the waist). */
const USUAL = { dress: 98, top: 62, shirt: 74, skirt: 62, sleeveShort: 22, sleeveLong: 58 } as const;

const r = (v: number) => Math.round(v);

/**
 * The measurements to sew this garment for this person. Body numbers come with the room for that kind of garment;
 * lengths come from where the garment sits on them in the try-on (hem, sleeve end) and their height. Rows with no
 * number are left for the tailor to take.
 */
export function sewSpec(category: string, body: Measurements, how: "MEASURED" | "TWIN", size: string | null, extent: Extent | null): Spec {
  const kind = kindOf(category);
  const height = body.heightCm ?? null;
  const fromTry = (a: number, b: number, extra = 0) => (height && extent ? r((b - a) * height + extra) : null);
  const rows: Row[] = [];
  const add = (key: string, label: string, cm: number | null | undefined, h: How) => rows.push({ key, label, cm: cm == null ? null : r(cm), how: cm == null ? h : h });

  const bodyRows = (k: "dress" | "top" | "shirt" | "skirt") => {
    const e = EASE[k];
    if (k !== "skirt") add("bust", k === "dress" ? "Bust" : "Chest", body.bustCm != null ? body.bustCm + e.bust : null, how);
    add("waist", "Waist", body.waistCm != null ? body.waistCm + e.waist : null, how);
    if (k !== "top" && k !== "shirt") add("hips", "Hips", body.hipsCm != null ? body.hipsCm + e.hips : null, how);
    if (k !== "skirt") add("shoulder", "Shoulder width", body.shoulderCm, how);
    if (k === "shirt") add("neck", "Neck", body.neckCm != null ? body.neckCm + 2 : null, how);
  };
  // Shoulder to hem: the try-on measures from the neck base; the shoulder point sits about 2 cm lower on the seam
  // line but the garment is measured over the shoulder, which adds about as much back.
  const length = (k: "dress" | "top" | "shirt") => {
    const cm = extent ? fromTry(extent.neck, extent.hem, 1) : null;
    add("length", "Length, shoulder to hem", cm ?? USUAL[k], cm != null ? "TRYON" : "USUAL");
  };
  const sleeve = () => {
    if (extent && extent.sleeve == null) return add("sleeve", "Sleeveless", null, "TRYON");
    // The arm hangs a little forward of straight down: about 5% longer than the drop.
    const cm = extent && extent.sleeve != null && height ? r((extent.sleeve - extent.neck) * height * 1.05) : null;
    if (cm != null) return add("sleeve", "Sleeve length", Math.min(cm, (body.sleeveCm ?? 64) + 2), "TRYON");
    add("sleeve", "Sleeve length", body.sleeveCm ?? USUAL.sleeveLong, body.sleeveCm != null ? how : "USUAL");
  };
  const skirtLength = () => {
    const cm = extent ? fromTry(extent.waist, extent.hem) : null;
    add("skirtLength", "Skirt length, waist to hem", cm ?? USUAL.skirt, cm != null ? "TRYON" : "USUAL");
  };

  if (kind === "skirt") {
    bodyRows("skirt");
    skirtLength();
  } else if (kind === "set") {
    bodyRows("top");
    add("hips", "Hips", body.hipsCm != null ? body.hipsCm + EASE.skirt.hips : null, how);
    sleeve();
    add("topLength", "Top length, shoulder to hem", USUAL.top, "USUAL");
    skirtLength();
  } else {
    bodyRows(kind);
    sleeve();
    length(kind);
  }
  if (height) add("height", "Height", height, how);
  return { size, rows, detected: Boolean(extent) && rows.some((x) => x.how === "TRYON") };
}

/** The message that goes with the link: plain enough for any tailor's WhatsApp. */
export function sewMessage(from: string, title: string, size: string | null, link: string) {
  return `${from} would like this sewn: ${title.toLowerCase()}${size ? `, size ${size}` : ""}. Measurements and pictures: ${link}`;
}
