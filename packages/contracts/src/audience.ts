/** Garment audience, without zod so client code can import "@nyambika/contracts/audience" cheaply. */
export const AUDIENCES = ["WOMEN", "MEN", "UNISEX"] as const;

/** Who a garment is cut for. On a shopper, their gender: WOMEN or MEN. */
export type Audience = (typeof AUDIENCES)[number];

/** The one rule: a shopper is offered, and can try on, only pieces cut for them. Not asked yet (null) = no limit. */
export function suitsShopper(garment: Audience | undefined, wears: Audience | null | undefined): boolean {
  return !garment || garment === "UNISEX" || !wears || garment === wears;
}

/** Starting label for a new piece, from its category and title. The maker confirms or changes it. */
export function audienceFor(category: string, title = ""): Audience {
  if (/^(dress|skirt|umushanana|wrap|blouse|gown)$/i.test(category.trim())) return "WOMEN";
  return /\b(dress|gown|skirt|blouse|bodice|sundress|umushanana)\b/i.test(title) ? "WOMEN" : "UNISEX";
}
