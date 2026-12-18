import type { Tailor } from "./own";

/** Have it sewn (apps/api modules/sew): a garment someone brought, with its measurements, sent to a tailor. */
export type How = "MEASURED" | "TWIN" | "TRYON" | "USUAL";
export interface SewRow { key: string; label: string; cm: number | null; how: How }
export interface SewSpec {
  piece: { id: string; title: string; category: string; cutout: string; image: string | null };
  size: string | null;
  rows: SewRow[];
  detected: boolean;
  basis: "MEASURED" | "TWIN" | "NONE";
  tailors: Tailor[];
}
export interface SewSent { id: string; link: string; text: string; toName: string | null; notified: boolean }
export interface SewMine { id: string; title: string; cutout: string | null; toName: string | null; link: string; openedAt: string | null; live: boolean; createdAt: string }
export interface SewView {
  from: string | null;
  phone: string | null;
  title: string;
  category: string;
  garment: string;
  preview: string | null;
  size: string | null;
  rows: SewRow[];
  note: string | null;
  sentAt: string;
}
