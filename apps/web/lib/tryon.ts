import { api } from "@/lib/api";
import type { OwnPiece } from "@/lib/own";

/** The try-on studio (apps/api fitting): any garment on MyTwin or on a photo of a person. */
export type Who = "TWIN" | "PHOTO";
export interface Person { id: string; kept: boolean; preview: string }
export interface Studio {
  left: number;
  cap: number;
  wears: "WOMEN" | "MEN" | "UNISEX" | null;
  twin: { own: boolean; size: string | null; preview: string };
  person: Person | null;
}
export interface ShopGarment { variantId: string; productId: string; title: string; priceRwf: number; category: string; colourHex: string; maker: string; handle: string; cutout: string | null }
export interface Try {
  id: string;
  who: Who;
  source: "UPLOAD" | "CLOSET" | "SHOP";
  title: string;
  category: string;
  colourHex: string;
  status: "QUEUED" | "GENERATING" | "GUARDING" | "DELIVERED" | "WITHHELD" | "FAILED";
  image: string | null;
  thumb: string | null;
  before: string | null;
  saved: boolean;
  canShare: boolean;
  share: string | null;
  ownPieceId: string | null;
  variantId: string | null;
  sewBatch: string | null;
  product: { id: string; handle: string; maker: string; priceRwf: number } | null;
  createdAt: string;
}

export const making = (t: Pick<Try, "status">) => t.status === "QUEUED" || t.status === "GENERATING" || t.status === "GUARDING";

/** A person photo. It is checked like a twin's; the answer carries a short-lived preview. */
export function addPerson(file: File, keep: boolean) {
  const body = new FormData();
  body.append("file", file);
  body.append("consent", "true");
  body.append("keep", String(keep));
  return api<Person>("/tryon/person", { method: "POST", body });
}

/** A garment photo, read into the pieces found in it. Nothing is tried on yet. */
export function addGarment(file: File) {
  const body = new FormData();
  body.append("file", file);
  return api<{ batchId: string; pieces: OwnPiece[] }>("/tryon/garment", { method: "POST", body });
}

/** The picture behind a short-lived link, held in memory for as long as the page needs it. */
export async function hold(url: string) {
  const r = await fetch(url, { credentials: "include" });
  if (!r.ok) throw new Error("Picture not available");
  return URL.createObjectURL(await r.blob());
}
