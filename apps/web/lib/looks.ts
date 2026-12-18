import { api } from "./api";

export interface Look {
  id: string;
  rank: number;
  saved: boolean;
  status: "PENDING" | "QUEUED" | "GENERATING" | "GUARDING" | "DELIVERED" | "WITHHELD" | "FAILED";
  image: string | null;
  onTwin: boolean;
  tier: string;
  c2pa: { signed: boolean; sha256: string; model: string } | null;
  guardPassed: boolean | null;
  /** Failed because try-on was offline, not because of the garment. */
  offline?: boolean;
  latencyMs: number | null;
  intentSessionId: string;
  product: { id: string; title: string; priceRwf: number; madeToOrder: boolean; leadTimeDays: number; category: string; fabric: string; tryOn?: "PUBLIC" | "PRIVATE" | "OFF" };
  variant: { id: string; colourName: string; colourHex: string; sizes: string[]; inStock: boolean };
  variants: { id: string; colourName: string; colourHex: string }[];
  maker: { pageId: string; name: string; handle: string; memberType: string; verified: boolean; sector: string; whatsapp: string; madeBy: string[] };
}

/** A look in the shopper's "tried on" list; `thumb` is a small copy of the picture. */
export type TriedLook = Look & { thumb: string | null };

/** A look in the shopper's library. */
export type LibraryLook = TriedLook & { at: string | null; canShare: boolean; share: { url: string; views: number } | null };

export const isRendering = (s: Look["status"]) => s === "PENDING" || s === "QUEUED" || s === "GENERATING" || s === "GUARDING";

/** Waits for a look being made. The API ends every render, as delivered or failed; after half a minute, ask less often. */
export async function untilMade(look: Look, live: () => boolean): Promise<Look> {
  for (let i = 0; isRendering(look.status) && live(); i++) {
    await new Promise((r) => setTimeout(r, i < 30 ? 1000 : 2500));
    look = await api<Look>(`/looks/${look.id}`);
  }
  return look;
}

export const TYPE_ICON: Record<string, string> = { TAILOR: "Tailor", COOPERATIVE: "Cooperative", SELLER: "Seller" };
